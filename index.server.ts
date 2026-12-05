import type { PluginServerContext } from "@getpaseo/plugin/server";
import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import { getProjectLabels } from "./shared/contracts";
import { ProjectLabelsScanner } from "./server/project-labels";

function ensureFreshBundle() {
  const webDistDir = "/Applications/Paseo.app/Contents/Resources/app-dist/_expo/static/js/web";
  const htmlPath = "/Applications/Paseo.app/Contents/Resources/app-dist/index.html";
  if (!fs.existsSync(webDistDir) || !fs.existsSync(htmlPath)) return;

  try {
    const htmlContent = fs.readFileSync(htmlPath, "utf-8");
    const files = fs.readdirSync(webDistDir);
    
    // Split chunks also use index-*.js; only the entry includes Metro bootstrap.
    const entryFiles = files.filter(f => {
      if (!/^index-(?!custom-)[^/]+\.js$/.test(f)) return false;
      const fd = fs.openSync(path.join(webDistDir, f), "r");
      try {
        const prefix = Buffer.alloc(256);
        const length = fs.readSync(fd, prefix, 0, prefix.length, 0);
        return prefix.toString("utf8", 0, length).startsWith("var __BUNDLE_START_TIME__=");
      } finally {
        fs.closeSync(fd);
      }
    });
    if (entryFiles.length !== 1) {
      console.error(`[session-hub] Expected one Metro entry bundle, found ${entryFiles.length}; leaving HTML unchanged`);
      return;
    }
    const baseFilePath = path.join(webDistDir, entryFiles[0]);
    let content = fs.readFileSync(baseFilePath, "utf-8");

    // 1. Patch AssistantForkMenu
    const targetMenu = 'y("message.actions.forkInNewWorkspace")})]})';
    const replaceMenu = 'y("message.actions.forkInNewWorkspace")}),(0,f.jsx)(u.DropdownMenuItem,{closeOnSelect:!1,disabled:M&&"project"!==D,leading:v,onSelect:C("project"),status:"project"===D?"pending":void 0,testID:`${c}-new-project`,children:y("message.actions.forkInNewProject")||"分叉到其他项目..."})]})';
    if (content.includes(targetMenu) && !content.includes("forkInNewProject")) {
      content = content.replace(targetMenu, replaceMenu);
    }

    // 2. Patch useForkAgent
    const targetFork = 'const C=await W(),F=o.projectPlacement?.checkout?.cwd?.trim()||o.cwd.trim()||void 0;I&&f.useWorkspaceDraftSubmissionStore.getState().setDraftSetup({draftId:C,setup:I,sourceDirectory:F}),j.push((0,k.buildNewWorkspaceRoute)({serverId:w,sourceDirectory:F,displayName:o.projectPlacement?.projectName,projectId:o.projectPlacement?.projectKey,draftId:C}))';
    const replaceFork = 'const C=await W(),F="project"===s?void 0:(o.projectPlacement?.checkout?.cwd?.trim()||o.cwd.trim()||void 0);I&&f.useWorkspaceDraftSubmissionStore.getState().setDraftSetup({draftId:C,setup:I,sourceDirectory:F}),j.push((0,k.buildNewWorkspaceRoute)({serverId:w,sourceDirectory:F,displayName:"project"===s?void 0:o.projectPlacement?.projectName,projectId:"project"===s?void 0:o.projectPlacement?.projectKey,draftId:C}))';
    if (content.includes(targetFork)) {
      content = content.replace(targetFork, replaceFork);
    }

    // 3. Patch zh translations
    const zhTarget = 'forkInNewWorkspace:"\\u5206\\u53c9\\u5230\\u65b0\\u5de5\\u4f5c\\u533a"';
    const zhReplace = 'forkInNewWorkspace:"\\u5206\\u53c9\\u5230\\u65b0\\u5de5\\u4f5c\\u533a",forkInNewProject:"\\u5206\\u53c9\\u5230\\u5176\\u4ed6\\u9879\\u76ee..."';
    if (content.includes(zhTarget) && !content.includes(zhReplace)) {
      content = content.replace(zhTarget, zhReplace);
    }

    // 4. Patch en translations
    const enTarget = 'forkInNewWorkspace:"Fork in a new workspace"';
    const enReplace = 'forkInNewWorkspace:"Fork in a new workspace",forkInNewProject:"Fork in other project..."';
    if (content.includes(enTarget) && !content.includes(enReplace)) {
      content = content.replace(enTarget, enReplace);
    }

    // Name the bundle by content hash so Electron's HTTP/code cache can't serve a stale copy
    const hash = crypto.createHash("sha1").update(content).digest("hex").slice(0, 12);
    const customBundleName = `index-custom-${hash}.js`;
    const customBundlePath = path.join(webDistDir, customBundleName);
    if (!fs.existsSync(customBundlePath)) {
      fs.writeFileSync(customBundlePath, content, "utf-8");
    }
    for (const f of files) {
      if (f.startsWith("index-custom-") && f.endsWith(".js") && f !== customBundleName) {
        fs.unlinkSync(path.join(webDistDir, f));
      }
    }

    if (!htmlContent.includes(customBundleName)) {
      const newHtml = htmlContent.replace(/src="\/_expo\/static\/js\/web\/index-[^"]+\.js"/, `src="/_expo/static/js/web/${customBundleName}"`);
      fs.writeFileSync(htmlPath, newHtml, "utf-8");
      console.log(`[session-hub] Cache-busted HTML pointing to: ${customBundleName}`);
    }
  } catch (e) {
    console.error("[session-hub] Error updating custom bundle:", e);
  }
}

export default function contribute(server: PluginServerContext) {
  ensureFreshBundle();
  const labelScanner = new ProjectLabelsScanner();

  server.handle(getProjectLabels, async (_input, { paseo }) => {
    return labelScanner.getLabels(paseo);
  });

  const webDistDir = "/Applications/Paseo.app/Contents/Resources/app-dist/_expo/static/js/web";
  let watcher: fs.FSWatcher | null = null;
  if (fs.existsSync(webDistDir)) {
    try {
      watcher = fs.watch(webDistDir, (eventType, filename) => {
        if (filename && filename.startsWith("index-") && !filename.startsWith("index-custom-") && filename.endsWith(".js")) {
          setTimeout(() => ensureFreshBundle(), 300);
        }
      });
    } catch {
      // Ignore
    }
  }

  const interval = setInterval(() => {
    ensureFreshBundle();
  }, 30000);

  return () => {
    if (watcher) watcher.close();
    clearInterval(interval);
  };
}
