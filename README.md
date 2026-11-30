# Markdown Editor Redirect

当 Agent 将磁盘上的 `.md` 或 `.markdown` 打开为普通文本标签页时，扩展会在同一编辑器组切换到 VS Code 内置的 **Markdown Editor**。支持大写扩展名，无运行时依赖。

Automatically opens newly created Markdown text tabs in VS Code’s built-in Markdown Editor, with a per-file Text Editor override.

## 安装

需要桌面版 VS Code **1.148.0 或更新的 1.x 版本**，并启用内置的 Markdown Language Features。

1. 打开命令面板（macOS 按 `⌘⇧P`，Windows/Linux 按 `Ctrl+Shift+P`）。
2. 从 [GitHub 最新发布页](https://github.com/JiangXY98/markdown-editor-redirect/releases/latest) 下载 VSIX。本地开发副本的安装包位于 `dist/`。
3. 运行 **Extensions: Install from VSIX…**（扩展：从 VSIX 安装），选择 `markdown-editor-redirect-0.1.1.vsix`。如果 VS Code 提示重新加载，按提示操作。

也可以在 VSIX 所在目录运行：

```sh
code --install-extension ./markdown-editor-redirect-0.1.1.vsix
```

安装后，从 Agent 对话里重新打开一个尚未打开的 Markdown 文件即可验证。扩展默认开启，沿用现有的编辑器关联设置。

## 显式使用 Text Editor

- **当前文件**：运行 **Markdown Editor Redirect: Keep This File in Text Editor**。若当前在 Markdown Editor 中，命令会切回 Text Editor。此文件在当前窗口重新打开时仍可保持文本模式，重新加载窗口后恢复自动切换。若 Markdown Editor 中有未保存修改，请先保存。
- **暂停自动切换**：在设置中搜索 `markdownEditorRedirect.enabled` 并关闭。暂停期间，也可以照常用 VS Code 自带的 **Reopen Editor With… → Text Editor**。重新开启设置后，从下一次新开的文本标签页起恢复自动切换。

## 行为与边界

- VS Code 的公开标签页事件没有打开者信息。只要符合条件，无论是 Agent 还是其他入口新开的文本标签页，都可能切换。已打开的标签页不会被批量处理，后台新开的标签页会在选中时检查。
- 只处理可信工作区的单文件文本标签页。跳过未命名文件、尚有未保存修改的文件、固定标签和 VS Code 的 diff/merge 标签。部分 Agent 用普通文本标签页加装饰来画内联差异，公开标签页 API 无法识别这种实现，查看这类差异时可用文本模式命令或关闭自动切换。
- 目标标签页以普通标签形式打开，即使源标签页是预览标签。扩展尽量传递文本选区，原生 Markdown Editor 决定如何定位。
- 内置 Markdown Editor 的 ID 为 `vscode.markdown.editor`，Markdown Preview 的 ID 为 `vscode.markdown.preview.editor`，内置 Text Editor 在 `vscode.openWith` 中用 `default`。
- `vscode.openWith` 可在同组创建第二个编辑器，返回值不提供目标标签页。扩展通过公开的 Tabs API 确认同组出现同 URI 的指定编辑器，再检查源标签页及文档的脏状态，并只关闭那个源标签页。内置的重开命令在工作台内部替换 editor input，扩展依赖的是公开的打开与关闭接口。

参考：[内置编辑器声明](https://github.com/microsoft/vscode/blob/main/extensions/markdown-language-features/package.json) · [VS Code Tabs API](https://code.visualstudio.com/api/references/vscode-api#TabGroups) · [内置命令](https://code.visualstudio.com/api/references/commands) · [工作台打开与重开实现](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/parts/editor/editorCommands.ts)

## 从源码打包

在仓库根目录运行以下命令，安装包会输出到 `dist/`。

```sh
mkdir -p dist
npx --yes @vscode/vsce@4.1.1 package --no-dependencies --out dist/
```

`test/integration.js` 可在 VS Code Extension Development Host 中作为 `--extensionTestsPath` 运行。测试会写入 Markdown 样例，请提供空的临时文件夹作为测试工作区，并为测试窗口使用独立的用户数据与扩展目录。

## 发布到 GitHub

将源码推送到 GitHub 后，从 `main` 创建对应版本的 Release。附上 `dist/` 中的 VSIX，并将 `CHANGELOG.md` 中对应版本的条目用作发布说明。GitHub 会提供该标签对应的源码压缩包。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。
