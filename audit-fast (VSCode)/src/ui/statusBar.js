import * as vscode from 'vscode';

export function createAuditStatusBar() {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  item.command = 'auditFast.runWorkspaceAudit';
  item.text = '$(shield) Audit';
  item.tooltip = 'Audit Fast findings. Click to run a workspace audit.';
  item.hide();
  return {
    update(counts) {
      item.text = `$(shield) Audit: ${counts.H} H · ${counts.M} M`;
      if (vscode.workspace.getConfiguration('auditFast').get('proMode')) item.show();
    },
    setVisible(visible) {
      if (visible) item.show(); else item.hide();
    },
    dispose() {
      item.dispose();
    }
  };
}
