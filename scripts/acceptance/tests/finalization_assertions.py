"""Explicit FIX5 contract assertions; never convert arbitrary failures to success."""
from pathlib import Path
import proof_common as common


def rejected_release(case, manager, state):
    with case.assertRaises(common.ProofError):
        manager.release(state['lane'], state['lease_id'])
    receipt = common.read_json(manager._receipt_path(state))
    case.assertIs(receipt['evidence_valid'], False)
    case.assertEqual(manager.status(), state)
    return receipt


def prepared_lease(case, action, manager, state, *, cancelled=False):
    with case.assertRaises(common.ReconciliationRequired):
        action()
    case.assertTrue(manager.handoff.is_dir())
    intent = common.read_json(manager.handoff / 'intent.json')
    case.assertEqual(intent['lease'], state)
    case.assertEqual(intent['action'], 'cancel' if cancelled else 'release')
    receipt = common.read_json(manager.handoff / 'prepared-receipt.json')
    case.assertIs(receipt['evidence_valid'], False)
    case.assertEqual(receipt['acceptance_status'], 'UNKNOWN')
    case.assertEqual(receipt['cancelled'], cancelled)
    case.assertFalse((manager.handoff / 'failure.json').exists())
    case.assertIsNone(manager.status())
    with case.assertRaises(common.ProofError):
        manager.acquire('K', 'fixture must await explicit reconciliation', 1)
    return receipt  # Inspection only, after asserting the public call raised.


def prepared_entrypoint(case, versions, output='deck'):
    with case.assertRaises(common.ReconciliationRequired):
        case.entrypoint(versions, output)
    receipt = common.read_json(case.root / output / 'deck-receipt.json')
    case.assertIs(receipt['evidence_valid'], False)
    case.assertEqual(receipt['acceptance_status'], 'UNKNOWN')
    case.assertEqual(receipt['version_before'], receipt['version_after'])
    for name, digest in receipt['files_sha256'].items():
        case.assertEqual(common.sha256(case.root / output / name), digest)
    operation = case.manager._operation_path(case.state)
    case.assertEqual(common.read_json(operation / 'operation.json')['status'], 'FINALIZING')
    case.assertFalse((operation / 'FAILED').exists())
    case.assertEqual(case.manager.state.read_bytes(), case.original)
    with case.assertRaises(common.ProofError):
        case.release()
    return receipt
