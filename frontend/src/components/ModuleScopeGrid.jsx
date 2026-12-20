import { ModuleIcon } from './Icons';
import { MODULE_CATEGORIES } from '../utils/formatters';

/**
 * Shared accessible module selection grid used in both Wizard Step 4 and Project Overview.
 * Preserves full dependency visualization without emojis or non-interactive div click traps.
 */
export function ModuleScopeGrid({
  availableModules,
  selectedModules,
  onToggleModule,
  disabled = false,
  idPrefix = 'mod',
}) {
  return (
    <div className="module-groups">
      {Object.entries(MODULE_CATEGORIES).map(([catKey, cat]) => {
        const availableCatKeys = cat.keys.filter(k => availableModules[k]);
        if (availableCatKeys.length === 0) return null;
        return (
          <div key={catKey} className="module-group">
            <h4 className="module-group-title">{cat.label}</h4>
            <div className="modules-grid">
              {availableCatKeys.map(key => {
                const mod = availableModules[key];
                const isSelected = selectedModules.includes(key);
                const missingDeps = mod.hard_deps?.filter(d => !selectedModules.includes(d)) || [];
                const checkId = `${idPrefix}-${key}`;

                return (
                  <label
                    key={key}
                    htmlFor={checkId}
                    className={`module-card${isSelected ? ' selected' : ''}${
                      isSelected && missingDeps.length > 0 ? ' has-warning' : ''
                    }`}
                  >
                    <div className="module-card-top">
                      <input
                        id={checkId}
                        type="checkbox"
                        className="native-check"
                        checked={isSelected}
                        disabled={disabled}
                        onChange={() => onToggleModule(key)}
                      />
                      <ModuleIcon moduleKey={key} />
                      <span className="module-name">{mod.label}</span>
                    </div>
                    <span className="module-desc">{mod.description}</span>

                    {mod.hard_deps?.length > 0 && (
                      <div className="module-deps">
                        <span className="dep-label">Requires:</span>
                        {mod.hard_deps.map(d => {
                          const met = selectedModules.includes(d);
                          return (
                            <span key={d} className={`dep-tag ${met ? 'met' : 'unmet'}`}>
                              {availableModules[d]?.label || d}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {mod.recommended_deps?.length > 0 && (
                      <div className="module-deps">
                        <span className="dep-label">Recommended:</span>
                        {mod.recommended_deps.map(d => {
                          const met = selectedModules.includes(d);
                          return (
                            <span key={d} className={`dep-tag recommended ${met ? 'met' : ''}`}>
                              {availableModules[d]?.label || d}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
