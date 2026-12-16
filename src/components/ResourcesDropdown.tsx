import { useEffect, useRef, useState } from 'react';
import { WarningStatusImgIcon } from './DashboardIcon';
import { MaterialIcon } from './MaterialIcon';

export type FeatureModalId =
  | 'charts'
  | 'inputs-simulate'
  | 'inputs-manual'
  | 'inputs-climate'
  | 'alerts'
  | 'settings'
  | 'sources';

interface ResourceItem {
  id: FeatureModalId;
  label: string;
  iconName: string;
}

interface ResourcesDropdownProps {
  onSelectFeature: (id: FeatureModalId) => void;
}

export function ResourcesDropdown({ onSelectFeature }: ResourcesDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const items: ResourceItem[] = [
    {
      id: 'charts',
      label: 'Telemetry Charts',
      iconName: 'monitoring',
    },
    {
      id: 'inputs-simulate',
      label: 'Live Simulation & Faults',
      iconName: 'play_circle',
    },
    {
      id: 'inputs-manual',
      label: 'Manual Sensor Reading',
      iconName: 'tune',
    },
    {
      id: 'inputs-climate',
      label: 'CSV & Climate APIs',
      iconName: 'cloud_sync',
    },
    {
      id: 'alerts',
      label: 'Alerts & Sent Messages',
      iconName: 'notifications_active',
    },
    {
      id: 'settings',
      label: 'Site & SMS Settings',
      iconName: 'settings',
    },
    {
      id: 'sources',
      label: 'Data Sources',
      iconName: 'database',
    },
  ];

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  function selectItem(id: FeatureModalId) {
    onSelectFeature(id);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl border border-[#2F466B] bg-[#162238]/95 hover:bg-[#1E2E4A] text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        <MaterialIcon name="grid_view" className="text-[17px] text-cyan-400" />
        <span>Resources</span>
        <MaterialIcon
          name="expand_more"
          className={`text-[18px] text-slate-300 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Resources"
          className="absolute left-1/2 -translate-x-1/2 mt-2 w-64 sm:w-72 rounded-xl border border-[#BBD9EE] bg-[#EDF6FC]/95 backdrop-blur-sm shadow-xl overflow-hidden z-40"
        >
          <div className="divide-y divide-[#D2E6F5]">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => selectItem(item.id)}
                className="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-sm font-medium text-slate-900 hover:bg-[#DCEEF9] transition-colors"
              >
                {item.id === 'alerts' ? (
                  <WarningStatusImgIcon className="w-[18px] h-[18px]" />
                ) : (
                  <MaterialIcon name={item.iconName} className="text-[18px] text-sky-700 shrink-0" />
                )}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
