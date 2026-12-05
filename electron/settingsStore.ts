import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { AppSettings, DEFAULT_SETTINGS } from '../src/shared/types';

export class SettingsStore {
  private readonly filePath: string;
  private settings: AppSettings;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'settings.json');
    this.settings = this.load();
  }

  private load(): AppSettings {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          trackOffsets: { ...(parsed.trackOffsets ?? {}) },
          pinnedStyles: Array.isArray(parsed.pinnedStyles) && parsed.pinnedStyles.length > 0
            ? parsed.pinnedStyles
            : [...DEFAULT_SETTINGS.pinnedStyles]
        };
      }
    } catch {
      // Fall back to defaults on corrupt settings file
    }
    return { ...DEFAULT_SETTINGS, trackOffsets: {} };
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.settings, null, 2), 'utf-8');
    } catch {
      // Ignore write failure
    }
  }

  public get(): AppSettings {
    return this.settings;
  }

  public update(patch: Partial<AppSettings>): AppSettings {
    this.settings = {
      ...this.settings,
      ...patch,
      trackOffsets: patch.trackOffsets
        ? { ...this.settings.trackOffsets, ...patch.trackOffsets }
        : this.settings.trackOffsets
    };
    this.save();
    return this.settings;
  }

  public setTrackOffset(trackKey: string, offsetMs: number): AppSettings {
    const clamped = Math.max(-10000, Math.min(10000, Math.round(offsetMs)));
    this.settings = {
      ...this.settings,
      trackOffsets: {
        ...this.settings.trackOffsets,
        [trackKey]: clamped
      }
    };
    this.save();
    return this.settings;
  }
}
