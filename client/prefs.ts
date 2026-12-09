import { useSettings, useTranslation } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_HUB_PREFERENCES, type HubPreferencesValues, hubPreferences } from "../shared/settings";
import { messages } from "./i18n";

type Patch = Partial<HubPreferencesValues>;

interface InFlight {
  readonly patch: Patch;
  /** 提交时所基于的 revision；保存成功后等它变化才算落盘、才提交下一批。 */
  readonly revision: string;
  done: boolean;
}

export interface Preferences {
  /** 已保存值叠加尚未落盘的补丁，界面一律读这个。 */
  readonly values: HubPreferencesValues;
  readonly status: "loading" | "error" | "invalid" | "ready";
  readonly error: string | null;
  /** 基于当前显示值计算补丁；连续调用会合并成一次保存。 */
  readonly update: (makePatch: (current: HubPreferencesValues) => Patch) => void;
  readonly reload: () => void;
  readonly reset: () => void;
}

function sameValues(a: HubPreferencesValues, b: HubPreferencesValues): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * 偏好保存队列：同一时刻只有一次保存在途，后续改动先合并在 pending 里；
 * 等 revision 变化（上一次保存已反映到 settings）后，用最新 revision 和最新值提交下一批。
 * 保存返回 false（revision 冲突等）时 reload 一次再在最新值上重试；仍失败则提示并撤回本地改动。
 */
export function usePreferences(): Preferences {
  const settings = useSettings(hubPreferences);
  const toast = useToast();
  const { t } = useTranslation(messages);
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => setTick((n) => n + 1), []);

  const pendingRef = useRef<Patch | null>(null);
  const inFlightRef = useRef<InFlight | null>(null);
  const retriedRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const toastRef = useRef({ toast, t });
  toastRef.current = { toast, t };

  const revision = settings.status === "ready" ? settings.revision : null;

  useEffect(() => {
    const current = settingsRef.current;
    if (current.status !== "ready") return;

    const inFlight = inFlightRef.current;
    if (inFlight) {
      // 保存成功且 settings 已换到新 revision，这一批才算完成。
      if (inFlight.done && inFlight.revision !== current.revision) inFlightRef.current = null;
      else return;
    }

    const patch = pendingRef.current;
    if (!patch) return;
    pendingRef.current = null;

    const next = { ...current.values, ...patch };
    if (sameValues(next, current.values)) {
      bump();
      return;
    }

    const submitted: InFlight = { patch, revision: current.revision, done: false };
    inFlightRef.current = submitted;
    void current
      .save(next, current.revision)
      .then(async (ok) => {
        if (ok) {
          retriedRef.current = false;
          submitted.done = true;
          bump();
          return;
        }
        inFlightRef.current = null;
        if (!retriedRef.current) {
          // 多半是 revision 冲突：拉最新文档后，把这批补丁合并到最新值上再存一次。
          retriedRef.current = true;
          pendingRef.current = { ...patch, ...pendingRef.current };
          await settingsRef.current.reload();
          bump();
          return;
        }
        retriedRef.current = false;
        pendingRef.current = null;
        const { toast: toastApi, t: translate } = toastRef.current;
        toastApi.error(translate("prefs.saveFailed"));
        bump();
      })
      .catch((error: unknown) => {
        inFlightRef.current = null;
        pendingRef.current = null;
        retriedRef.current = false;
        const { toast: toastApi, t: translate } = toastRef.current;
        toastApi.error(`${translate("prefs.saveFailed")} (${String(error)})`);
        bump();
      });
  }, [settings.status, revision, tick, bump]);

  const base = settings.status === "ready" ? settings.values : DEFAULT_HUB_PREFERENCES;
  const values: HubPreferencesValues = {
    ...base,
    ...inFlightRef.current?.patch,
    ...pendingRef.current,
  };
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const update = useCallback(
    (makePatch: (current: HubPreferencesValues) => Patch) => {
      const patch = makePatch(valuesRef.current);
      pendingRef.current = { ...pendingRef.current, ...patch };
      valuesRef.current = { ...valuesRef.current, ...patch };
      bump();
    },
    [bump],
  );

  const reload = useCallback(() => {
    void settingsRef.current.reload();
  }, []);

  const reset = useCallback(() => {
    void settingsRef.current.reset().then((ok) => {
      if (ok) return;
      const { toast: toastApi, t: translate } = toastRef.current;
      toastApi.error(translate("prefs.resetFailed"));
    });
  }, []);

  return {
    values,
    status: settings.status,
    error: settings.status === "error" || settings.status === "invalid" ? settings.error : null,
    update,
    reload,
    reset,
  };
}
