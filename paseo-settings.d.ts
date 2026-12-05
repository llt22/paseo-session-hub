// Supplements paseo-plugin.d.ts (scaffolded from an older SDK) with the persisted-settings API
// the Paseo app provides at runtime (app >= 0.16, which also accepts `scope: "device"`).

declare module "@getpaseo/plugin" {
  import type { ZodType } from "zod";

  export interface SettingsDefinition<Schema extends ZodType = ZodType> {
    id: string;
    /** "host": shared by clients of the daemon. "device": stays on the device running the app. */
    scope: "host" | "device";
    version: number;
    schema: Schema;
    migrate?: (values: unknown, fromVersion: number) => unknown | Promise<unknown>;
  }

  export function defineSettings<Schema extends ZodType>(
    definition: SettingsDefinition<Schema>,
  ): SettingsDefinition<Schema>;
}

declare module "@getpaseo/plugin/client" {
  import type { SettingsDefinition } from "@getpaseo/plugin";
  import type { ZodType, output as ZodOutput } from "zod";

  export type SettingsState<Schema extends ZodType> = (
    | { status: "loading" }
    | { status: "error"; error: string }
    | { status: "invalid"; error: string; revision: string }
    | { status: "ready"; values: ZodOutput<Schema>; revision: string }
  ) & {
    saving: boolean;
    saveError: string | null;
    /** Saves the whole document against the displayed revision. Never throws. */
    save(values: ZodOutput<Schema>, revision: string): Promise<boolean>;
    reset(): Promise<boolean>;
    reload(): Promise<void>;
  };

  export function useSettings<Schema extends ZodType>(
    definition: SettingsDefinition<Schema>,
  ): SettingsState<Schema>;
}
