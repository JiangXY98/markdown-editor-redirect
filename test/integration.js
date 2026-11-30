'use strict';

const assert = require('node:assert/strict');
const vscode = require('vscode');

const { publisher, name } = require('../package.json');
const extensionId = `${publisher}.${name}`;
const editorId = 'vscode.markdown.editor';
const setting = 'markdownEditorRedirect';
const tabs = vscode.window.tabGroups;

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function until(description, condition) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (condition()) {
      console.log('PASS: ' + description);
      return;
    }
    await pause(100);
  }
  const state = tabs.all.map(group => ({
    column: group.viewColumn,
    tabs: group.tabs.map(tab => ({
      input: tab.input.constructor.name,
      file: tab.input.uri?.path,
      view: tab.input.viewType,
      active: tab.isActive,
      dirty: tab.isDirty
    }))
  }));
  assert.fail(description + '\nTabs: ' + JSON.stringify(state));
}

async function run() {
  const root = vscode.workspace.workspaceFolders[0].uri;
  const file = name => vscode.Uri.joinPath(root, name);
  const write = (uri, value) => vscode.workspace.fs.writeFile(uri, Buffer.from(value));
  const matches = (input, uri) => input.uri?.toString() === uri.toString();
  const text = (tab, uri) => tab.input instanceof vscode.TabInputText && matches(tab.input, uri);
  const rich = (tab, uri) => tab.input instanceof vscode.TabInputCustom &&
    tab.input.viewType === editorId && matches(tab.input, uri);
  const groupAt = column => tabs.all.find(group => group.viewColumn === column);
  const showText = (uri, options) => vscode.window.showTextDocument(uri, options);

  const [first, split, original, dirty, disabled, reopened] =
    ['first.md', 'split.markdown', 'original.md', 'dirty.md', 'disabled.md', 'reopened.MD'].map(file);
  for (const uri of [first, split, original, dirty, disabled, reopened]) {
    await write(uri, '# Example\n\nSecond paragraph.\n');
  }

  const extension = vscode.extensions.getExtension(extensionId);
  assert(extension);
  await until('extension activates at startup', () => extension.isActive);

  await showText(first, { preview: true, selection: new vscode.Range(2, 0, 2, 0) });
  await until('a preview .md opened by showTextDocument becomes one native Markdown tab',
    () => groupAt(1).tabs.filter(tab => matches(tab.input, first)).length === 1 &&
      rich(groupAt(1).activeTab, first));

  await showText(split, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
  await until('a .markdown opens in its original split group',
    () => groupAt(2)?.tabs.some(tab => rich(tab, split)) &&
      !groupAt(2).tabs.some(tab => text(tab, split)) &&
      !groupAt(1).tabs.some(tab => matches(tab.input, split)));

  await vscode.commands.executeCommand('vscode.openWith', split, editorId, { viewColumn: 2 });
  await vscode.commands.executeCommand(setting + '.keepText');
  await until('Keep This File in Text Editor closes the clean Markdown tab',
    () => text(groupAt(2).activeTab, split) && !groupAt(2).tabs.some(tab => rich(tab, split)));
  await tabs.close(groupAt(2).activeTab);
  await showText(split, { viewColumn: 2 });
  await pause(500);
  assert(text(groupAt(2).activeTab, split), 'Text exemption survives closing and reopening');
  console.log('PASS: explicit Text Editor choice survives a new open in the same window');

  const dirtyDocument = await vscode.workspace.openTextDocument(dirty);
  const edit = new vscode.WorkspaceEdit();
  edit.insert(dirty, new vscode.Position(0, 0), 'Unsaved ');
  assert(await vscode.workspace.applyEdit(edit));
  await showText(dirty);
  await pause(500);
  assert(text(tabs.activeTabGroup.activeTab, dirty));
  assert(dirtyDocument.isDirty);
  assert(dirtyDocument.getText().startsWith('Unsaved '));
  console.log('PASS: dirty file stays in Text Editor with its unsaved change');

  const untitled = await vscode.workspace.openTextDocument({
    language: 'markdown'
  });
  await showText(untitled);
  await pause(500);
  assert(text(tabs.activeTabGroup.activeTab, untitled.uri));
  console.log('PASS: untitled Markdown stays in Text Editor');

  await vscode.commands.executeCommand('vscode.diff', original, first, 'Markdown diff');
  await pause(500);
  assert(tabs.activeTabGroup.activeTab.input instanceof vscode.TabInputTextDiff);
  console.log('PASS: a Markdown diff remains a diff');

  const config = vscode.workspace.getConfiguration(setting);
  await config.update('enabled', false, vscode.ConfigurationTarget.Global);
  await vscode.commands.executeCommand('vscode.openWith', disabled, 'default');
  await pause(500);
  assert(text(tabs.activeTabGroup.activeTab, disabled));
  const column = tabs.activeTabGroup.viewColumn;
  await vscode.commands.executeCommand('vscode.openWith', disabled, editorId);
  await until('vscode.openWith opens a second editor without closing the source',
    () => groupAt(column).tabs.some(tab => text(tab, disabled)) &&
      groupAt(column).tabs.some(tab => rich(tab, disabled)));

  await config.update('enabled', true, vscode.ConfigurationTarget.Global);
  assert(groupAt(column).tabs.some(tab => text(tab, disabled)), 'Enabling does not replace existing tabs');
  await vscode.commands.executeCommand('vscode.openWith', reopened, 'default');
  await until('switching back on redirects openWith default, including uppercase .MD',
    () => rich(tabs.activeTabGroup.activeTab, reopened) &&
      !tabs.activeTabGroup.tabs.some(tab => text(tab, reopened)));

  // Leave the isolated test window clean so VS Code can exit without a save prompt.
  await dirtyDocument.save();
  await tabs.close(tabs.all.flatMap(group => group.tabs).filter(tab => text(tab, untitled.uri)));
}

module.exports = { run };
