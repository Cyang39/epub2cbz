import { createSignal, For } from "solid-js";
import { handleEpub } from "./convert";

type LogEntry = { slot: string; text: string };

const [logs, setLogs] = createSignal<LogEntry[]>([]);

function log(text: string, slot: string) {
  setLogs(prev => {
    const index = prev.findIndex(entry => entry.slot === slot);
    if (index >= 0) {
      const next = [...prev];
      next[index] = { slot, text };
      return next;
    }
    return [...prev, { slot, text }];
  });
}

async function handleFiles(evt: Event) {
  const files = (evt.currentTarget as HTMLInputElement).files;
  if (!files || !files.length) return;
  Array.from(files).forEach((t, i) => log(`Waiting ${t.name} ....`, `_${i}`));
  for (let i = 0; i < files.length; i++) {
    await handleEpub(files[i], `_${i}`, log);
  }
}

export default function App() {
  return (
    <>
      <h3>Convert .epub file to .cbz file in browser</h3>
      <p>This web application is usually used to convert comic/manga. Because CBZ usually loads faster than ePub.</p>
      <p>
        <small>这个web应用可以将epub文件转换到cbz文件。一般cbz读取更快（但会丢失元数据）。</small>
        <small>[v0.3.0]</small>
      </p>
      <p>✏️ You can select multiple files. You can use 'save as...' to use this page offline.</p>
      <p><small>可以选择多个文件。可以通过“另存为...”离线使用本页面。</small></p>
      <p>⚠️ Please use latest Chrome/Edge/Firefox on PC. Other browsers like Safari may have bugs.</p>
      <p><small>请使用最新的Chrome/Edge/Firefox浏览器的PC版，其他浏览器可能没办法正常运行。</small></p>
      <input type="file" id="file" name="file" multiple onChange={handleFiles} /><br />
      <div id="log">
        <For each={logs()}>
          {(entry) => (
            <div id={entry.slot}>
              <p>{entry.text}</p>
            </div>
          )}
        </For>
      </div>
    </>
  );
}
