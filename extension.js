'use strict';

const vscode = require('vscode');

const markdownEditor = 'vscode.markdown.editor';
const settings = 'markdownEditorRedirect';

function markdownUri(input) {
  if (!(input instanceof vscode.TabInputText) &&
      !(input instanceof vscode.TabInputCustom && input.viewType === markdownEditor)) {
    return;
  }
  const { uri } = input;
  if ((uri.scheme === 'file' || uri.scheme === 'vscode-remote') &&
      /\.(md|markdown)$/i.test(uri.path)) {
    return uri;
  }
}

function isClean(tab, uri) {
  return !tab.isDirty && !vscode.workspace.textDocuments.some(document =>
    document.isDirty && document.uri.toString() === uri.toString()
  );
}

function activate(context) {
  const groups = vscode.window.tabGroups;
  const newTabs = new WeakSet();
  const timers = new Map();
  const keepText = new Set();

  function shouldRedirect(uri) {
    return !keepText.has(uri.toString()) &&
      vscode.workspace.isTrusted &&
      vscode.workspace.getConfiguration(settings).get('enabled', true);
  }

  async function switchEditor(tab, group, uri, viewType, stillAllowed) {
    if (group.activeTab !== tab || !group.tabs.includes(tab) ||
        !isClean(tab, uri) || !stillAllowed()) {
      return false;
    }

    const textEditor = vscode.window.visibleTextEditors.find(editor =>
      editor.viewColumn === group.viewColumn && editor.document.uri.toString() === uri.toString()
    );
    // Open a non-preview tab so the source preview cannot be replaced before the safety check.
    await vscode.commands.executeCommand('vscode.openWith', uri, viewType, {
      viewColumn: group.viewColumn,
      preserveFocus: true,
      preview: false,
      selection: textEditor?.selection
    });

    const targetOpened = group.tabs.some(({ input }) =>
      (viewType === 'default'
        ? input instanceof vscode.TabInputText
        : input instanceof vscode.TabInputCustom && input.viewType === viewType) &&
      input.uri.toString() === uri.toString()
    );
    if (!targetOpened) {
      return false;
    }
    if (!group.tabs.includes(tab)) {
      return true;
    }
    // The file may have changed while the Markdown Editor was loading.
    if (!stillAllowed() || !isClean(tab, uri)) {
      return false;
    }
    return groups.close(tab, true);
  }

  function schedule(tab) {
    if (!newTabs.has(tab) || !tab.isActive || timers.has(tab)) {
      return;
    }
    timers.set(tab, setTimeout(async () => {
      timers.delete(tab);
      const group = tab.group;
      if (group.activeTab !== tab) {
        return;
      }
      newTabs.delete(tab);
      const uri = markdownUri(tab.input);
      if (!uri || !shouldRedirect(uri)) {
        return;
      }
      const builtin = vscode.extensions.getExtension('vscode.markdown-language-features');
      if (!builtin?.packageJSON.contributes?.customEditors?.some(
        editor => editor.viewType === markdownEditor
      )) {
        return;
      }

      try {
        await switchEditor(tab, group, uri, markdownEditor, () =>
          tab.input instanceof vscode.TabInputText && !tab.isPinned && shouldRedirect(uri)
        );
      } catch (error) {
        console.warn('[Markdown Editor Redirect] Could not open the Markdown Editor.', error);
      }
    }, 150));
  }

  context.subscriptions.push(
    groups.onDidChangeTabs(({ opened, changed, closed }) => {
      for (const tab of closed) {
        clearTimeout(timers.get(tab));
        timers.delete(tab);
        newTabs.delete(tab);
      }
      for (const tab of opened) {
        const uri = markdownUri(tab.input);
        if (tab.input instanceof vscode.TabInputText && uri && shouldRedirect(uri)) {
          newTabs.add(tab);
          schedule(tab);
        }
      }
      for (const tab of changed) {
        schedule(tab);
      }
    }),
    vscode.commands.registerCommand(`${settings}.keepText`, async () => {
      const group = groups.activeTabGroup;
      const tab = group.activeTab;
      const uri = markdownUri(tab?.input);
      if (!uri) {
        await vscode.window.showInformationMessage('Open a Markdown file to keep it in Text Editor.');
        return;
      }
      if (tab.input instanceof vscode.TabInputText) {
        keepText.add(uri.toString());
        return;
      }
      if (!isClean(tab, uri)) {
        await vscode.window.showInformationMessage('Save the Markdown file before switching to Text Editor.');
        return;
      }

      keepText.add(uri.toString());
      try {
        if (await switchEditor(tab, group, uri, 'default', () => true)) {
          return;
        }
      } catch (error) {
        console.warn('[Markdown Editor Redirect] Could not open the Text Editor.', error);
      }
      await vscode.window.showWarningMessage('Could not switch this file to Text Editor.');
    }),
    {
      dispose() {
        for (const timer of timers.values()) {
          clearTimeout(timer);
        }
        timers.clear();
      }
    }
  );
}

module.exports = { activate };
