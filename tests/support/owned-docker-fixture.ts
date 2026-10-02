export function shouldRemoveOwnedDockerContainer(
  containerId: string | undefined,
  actualOwnerLabel: string | undefined,
  expectedOwnerLabel: string,
) {
  return Boolean(containerId && actualOwnerLabel === expectedOwnerLabel);
}
