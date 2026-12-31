// Showing evaluations: a blink over the code sent, and each result inline at
// the end of its form, until the document is next edited.

import * as vscode from "vscode";

import type { EvalResult } from "./server";

const blinkDecoration = vscode.window.createTextEditorDecorationType({
  backgroundColor: new vscode.ThemeColor("editor.findMatchHighlightBackground"),
});

export function blink(editor: vscode.TextEditor, range: vscode.Range): void {
  editor.setDecorations(blinkDecoration, [range]);
  setTimeout(() => editor.setDecorations(blinkDecoration, []), 300);
}

// The one line shown after a form: its values, else its error or the first
// line of its output.
export function summary(result: EvalResult): string {
  if (result.interrupted) {
    return "interrupted";
  }
  if (result.error) {
    return result.error.message.split("\n")[0] ?? "";
  }
  if (result.values.length > 0) {
    return result.values.map((value) => `=> ${value}`).join("  ");
  }
  return result.out.trim().split("\n")[0] ?? "";
}

// What the output panel gets: everything printed, then the error or the values.
export function transcript(result: EvalResult): string {
  const out = result.out && !result.out.endsWith("\n") ? `${result.out}\n` : result.out;
  const lines = result.error
    ? [result.error.message]
    : result.values.map((value) => `=> ${value}`);
  return out + lines.map((line) => `${line}\n`).join("");
}

// The line a result for range goes on: its last with code on it, so a
// selection of whole lines, which ends at the start of the next, isn't
// answered beside the form after it.
export function resultLine(lines: readonly string[], range: vscode.Range): number | undefined {
  // The document may have shrunk while the evaluation was running.
  if (range.start.line >= lines.length) {
    return undefined;
  }
  let line = range.end.line;
  while (line > range.start.line) {
    const text = line === range.end.line ? lines[line]?.slice(0, range.end.character) : lines[line];
    if (text?.trim()) {
      break;
    }
    line--;
  }
  return line;
}

export class Results implements vscode.Disposable {
  readonly output = vscode.window.createOutputChannel("Extempore");
  private readonly evaluated = new vscode.EventEmitter<EvalResult>();
  // each evaluation's result, as it is shown
  readonly onDidEvaluate = this.evaluated.event;
  private readonly value = vscode.window.createTextEditorDecorationType({
    after: { margin: "0 0 0 1em", color: new vscode.ThemeColor("editorCodeLens.foreground") },
  });
  private readonly error = vscode.window.createTextEditorDecorationType({
    after: { margin: "0 0 0 1em", color: new vscode.ThemeColor("editorError.foreground") },
  });
  private readonly shown = new Map<
    string,
    { value: vscode.DecorationOptions[]; error: vscode.DecorationOptions[] }
  >();
  private readonly subscriptions: vscode.Disposable[];
  private status: vscode.Disposable | undefined;

  constructor() {
    this.subscriptions = [
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.contentChanges.length > 0) {
          this.clear(event.document);
        }
      }),
      vscode.window.onDidChangeVisibleTextEditors(() => this.redraw()),
    ];
  }

  // In the output panel, in the status bar until the next result, and at the
  // end of range if there is one (a file evaluated cleanly has none).
  show(document: vscode.TextDocument, range: vscode.Range | undefined, result: EvalResult): void {
    this.evaluated.fire(result);
    this.output.append(transcript(result));
    const text = summary(result);
    this.status?.dispose();
    this.status = vscode.window.setStatusBarMessage(`Extempore: ${text || "evaluated"}`);
    if (!range || !text) {
      return;
    }
    const key = document.uri.toString();
    const shown = this.shown.get(key) ?? { value: [], error: [] };
    // a newer result for the same line replaces the older
    const line = resultLine(document.getText().split(/\r?\n/), range);
    if (line === undefined) {
      return;
    }
    shown.value = shown.value.filter((d) => d.range.start.line !== line);
    shown.error = shown.error.filter((d) => d.range.start.line !== line);
    const end = document.lineAt(line).range.end;
    const decoration: vscode.DecorationOptions = {
      range: new vscode.Range(end, end),
      renderOptions: { after: { contentText: text } },
      hoverMessage: new vscode.MarkdownString().appendCodeblock(
        result.error?.message ?? result.out + result.values.join("\n"),
      ),
    };
    (result.error || result.interrupted ? shown.error : shown.value).push(decoration);
    this.shown.set(key, shown);
    this.redraw();
  }

  clearAll(): void {
    this.shown.clear();
    this.redraw();
  }

  private clear(document: vscode.TextDocument): void {
    if (this.shown.delete(document.uri.toString())) {
      this.redraw();
    }
  }

  private redraw(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const shown = this.shown.get(editor.document.uri.toString());
      editor.setDecorations(this.value, shown?.value ?? []);
      editor.setDecorations(this.error, shown?.error ?? []);
    }
  }

  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
    this.status?.dispose();
    this.value.dispose();
    this.error.dispose();
    this.output.dispose();
    this.evaluated.dispose();
  }
}
