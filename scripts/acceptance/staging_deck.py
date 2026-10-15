"""Staging-only deck generation under an explicit central lease."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from deck_client import DeckClient, credentials, deck_arguments, sequence_argument, validate_generation
from proof_common import lock_root, STAGING, ReconciliationRequired, cli_entry, exclusive_lock, guard_url, invalidate_deck, local_path, operation_lock
from staging_lease import LeaseManager


def run(args):
    root = lock_root()
    guard_url(STAGING, origin_only=True)
    args.output = local_path(args.output)
    manager = LeaseManager()
    guard = lambda: manager.assert_held(args.lane, args.lease_id)
    client = DeckClient(STAGING, args.chapter_id, guard,
                        observe_health=lambda version: manager.observe_health(args.lane, args.lease_id, version),
                        health_transaction=lambda: manager.health_observation(args.lane, args.lease_id),
                        completion_guard=lambda: manager.assert_held(args.lane, args.lease_id, check_health=False))
    operation = None
    owns_output = False
    try:
        sequence = sequence_argument(args.sequence)
        args.output = validate_generation(args.output, args.meeting, sequence, args.timeout)
        owns_output = True
        pair = credentials('staging')
        manager.assert_held(args.lane, args.lease_id, check_health=False)
        # Only fully preflighted inputs may reach health/auth or acquire a lock.
        operation = manager.reserve_operation(args.lane, args.lease_id)
        def failure():
            try:
                invalidate_deck(args.output)
            finally:
                manager.fail_operation(operation)
        with operation_lock(manager._operation_path(operation['lease']) / 'executing.lock',
                            completion_guard=lambda: manager._after_unlock(operation['lease'], end),
                            failure_guard=failure):
            try:
                try:
                    with exclusive_lock(root / 'staging-generation.lock'):
                        client.login(pair)
                        client.generate(args.output, args.meeting, sequence, args.timeout)
                finally:
                    client.close()
                # All transport/session, archive and generation-lock cleanup is
                # done. FINALIZING is durable and never automatic acceptance.
                # Keep live exclusion through control cleanup and the final guard.
                end = manager.complete_operation(operation)
            except BaseException:
                try:
                    invalidate_deck(args.output)
                finally:
                    manager.fail_operation(operation)
                raise
        manager._after_unlock(operation['lease'], end)  # Includes semaphore release.
    except BaseException:
        try:
            if owns_output:
                invalidate_deck(args.output)
        finally:
            if operation is not None:
                manager.fail_operation(operation)
        raise
    finally:
        if operation is None:
            client.close()
    # No disk commit can prove this function's subsequent return. The durable
    # operation is deliberately retained for an independent controller decision.
    raise ReconciliationRequired('Generation finalization UNKNOWN; explicit controller reconciliation required')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    deck_arguments(parser)
    parser.add_argument('--lane', required=True)
    parser.add_argument('--lease-id', required=True)
    run(parser.parse_args())


if __name__ == '__main__':
    sys.exit(cli_entry(main))
