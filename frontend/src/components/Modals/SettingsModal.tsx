import React, { useState, useEffect } from 'react';
import { X, Settings, Sliders, Type, GitBranch, FolderOpen, Check, ChevronDown } from 'lucide-react';
import { selectWorkspaceDialog } from '../../utils/api';
import { SpellcheckMode } from '../../utils/spellchecker';

export interface EditorSettings {
  autoSave: boolean;
  autoSaveMode: 'blur' | 'debounce';
  fontSize: number;
  lineNumbers: boolean;
  wordWrap: boolean;
  defaultWorkspace: string;
  gitAutoRefresh: boolean;
  spellcheckMode: SpellcheckMode;
  smartTypography: boolean;
  checkUpdatesOnStartup: boolean;
}

const DEFAULT_SETTINGS: EditorSettings = {
  autoSave: true,
  autoSaveMode: 'blur',
  fontSize: 14,
  lineNumbers: true,
  wordWrap: true,
  defaultWorkspace: '',
  gitAutoRefresh: true,
  spellcheckMode: 'both',
  smartTypography: true,
  checkUpdatesOnStartup: true,
};

export function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem('agy_editor_settings');
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
    const legacyAutoSave = localStorage.getItem('agy_autosave');
    if (legacyAutoSave !== null) {
      return { ...DEFAULT_SETTINGS, autoSave: legacyAutoSave === 'true' };
    }
  } catch (err) {
    console.error('Failed to load settings', err);
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: EditorSettings) {
  try {
    localStorage.setItem('agy_editor_settings', JSON.stringify(settings));
    localStorage.setItem('agy_autosave', String(settings.autoSave));
  } catch (err) {
    console.error('Failed to save settings', err);
  }
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsChanged: (settings: EditorSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onSettingsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'editor' | 'git'>('general');
  const [settings, setSettings] = useState<EditorSettings>(loadSettings);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSettings(loadSettings());
      setSavedNotice(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleChange = <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    saveSettings(updated);
    onSettingsChanged(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleBrowseDefaultWorkspace = async () => {
    try {
      const selected = await selectWorkspaceDialog();
      if (selected) {
        handleChange('defaultWorkspace', selected);
      }
    } catch (err) {
      console.error('Failed to pick directory', err);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-900 border border-zinc-700 w-full max-w-xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-2 text-zinc-100 font-semibold text-sm">
            <Settings className="w-4 h-4 text-blue-400" />
            <span>Preferences & Settings</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body with Sidebar Tabs */}
        <div className="flex-1 flex overflow-hidden">
          {/* Tabs Sidebar */}
          <div className="w-40 bg-zinc-950/40 border-r border-zinc-800 p-2 space-y-1">
            <button
              onClick={() => setActiveTab('general')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'general'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>General</span>
            </button>

            <button
              onClick={() => setActiveTab('editor')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'editor'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Editor</span>
            </button>

            <button
              onClick={() => setActiveTab('git')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'git'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Git</span>
            </button>
          </div>

          {/* Content Pane */}
          <div className="flex-1 p-5 overflow-y-auto space-y-5 text-xs text-zinc-300">
            {activeTab === 'general' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Auto-Save</div>
                    <div className="text-zinc-400 text-[11px]">Automatically save modifications to disk</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoSave}
                    onChange={(e) => handleChange('autoSave', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Auto-Save Trigger</div>
                    <div className="text-zinc-400 text-[11px]">When auto-save should execute</div>
                  </div>
                  <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                    <button
                      type="button"
                      onClick={() => handleChange('autoSaveMode', 'blur')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                        settings.autoSaveMode === 'blur'
                          ? 'bg-blue-600 text-white shadow-sm font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-850'
                      }`}
                    >
                      On Tab Blur
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange('autoSaveMode', 'debounce')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                        settings.autoSaveMode === 'debounce'
                          ? 'bg-blue-600 text-white shadow-sm font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-850'
                      }`}
                    >
                      Debounced
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pb-3 border-b border-zinc-800/60">
                  <div className="font-medium text-zinc-100">Default Workspace Folder</div>
                  <div className="text-zinc-400 text-[11px]">Workspace opened automatically on launch</div>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      type="text"
                      value={settings.defaultWorkspace}
                      placeholder="e.g. /home/user/notes"
                      onChange={(e) => handleChange('defaultWorkspace', e.target.value)}
                      className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-zinc-200 text-xs font-mono focus:outline-none focus:border-blue-500"
                    />
                    <button
                      onClick={handleBrowseDefaultWorkspace}
                      className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors"
                      title="Browse Folder"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                      <span>Browse</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Check for Updates on Startup</div>
                    <div className="text-zinc-400 text-[11px]">Silently check GitHub Releases when launching the app</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.checkUpdatesOnStartup}
                    onChange={(e) => handleChange('checkUpdatesOnStartup', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {activeTab === 'editor' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Editor Font Size</div>
                    <div className="text-zinc-400 text-[11px]">Base text size in editor tabs</div>
                  </div>
                  <div className="relative">
                    <select
                      value={settings.fontSize}
                      onChange={(e) => handleChange('fontSize', Number(e.target.value))}
                      className="appearance-none bg-zinc-800 border border-zinc-700 rounded-lg pl-3 pr-8 py-1.5 text-zinc-100 focus:outline-none focus:border-blue-500 text-xs cursor-pointer"
                    >
                      <option value={12} className="bg-zinc-900 text-zinc-100">12 px (Small)</option>
                      <option value={14} className="bg-zinc-900 text-zinc-100">14 px (Default)</option>
                      <option value={16} className="bg-zinc-900 text-zinc-100">16 px (Medium)</option>
                      <option value={18} className="bg-zinc-900 text-zinc-100">18 px (Large)</option>
                      <option value={20} className="bg-zinc-900 text-zinc-100">20 px (Extra Large)</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Line Numbers</div>
                    <div className="text-zinc-400 text-[11px]">Show gutter line numbers in code editor</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.lineNumbers}
                    onChange={(e) => handleChange('lineNumbers', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Word Wrap</div>
                    <div className="text-zinc-400 text-[11px]">Soft wrap long lines of markdown text</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.wordWrap}
                    onChange={(e) => handleChange('wordWrap', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Smart Typography</div>
                    <div className="text-zinc-400 text-[11px]">
                      Replace arrows (--&gt; →, =&gt; ⇒), dashes, math &amp; symbols on Space in WYSIWYG mode
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.smartTypography}
                    onChange={(e) => handleChange('smartTypography', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="space-y-2 pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Spell Check Language</div>
                    <div className="text-zinc-400 text-[11px]">
                      Offline spell checking (right-click underlined words for suggestions or to add to dictionary)
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                    {(
                      [
                        { id: 'both', label: 'EN + DE' },
                        { id: 'en', label: 'English' },
                        { id: 'de', label: 'Deutsch' },
                        { id: 'off', label: 'Off' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleChange('spellcheckMode', opt.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                          settings.spellcheckMode === opt.id
                            ? 'bg-blue-600 text-white shadow-sm font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'git' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Auto-Refresh Git Status</div>
                    <div className="text-zinc-400 text-[11px]">Regularly poll repository for uncommitted changes</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.gitAutoRefresh}
                    onChange={(e) => handleChange('gitAutoRefresh', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 h-4">
            {savedNotice && (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Changes saved automatically</span>
              </>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
