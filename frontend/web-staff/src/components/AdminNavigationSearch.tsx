import { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { resources, vi } from '../utils/adminResources';
import { Empty, Modal } from './AdminUI';

function normalize(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase(); }

export function AdminNavigationSearch({ onNavigate, onClose, allowedResourceKeys, includeSettings }: { onNavigate: (page: string) => void; onClose: () => void; allowedResourceKeys: string[]; includeSettings: boolean }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const pages = [
    { key: 'dashboard', title: vi.overview, description: vi.overviewDesc },
    ...Object.entries(resources).filter(([key]) => key !== 'company-accounts' && allowedResourceKeys.includes(key)).map(([key, spec]) => ({ key, title: spec.title, description: spec.description })),
    ...(includeSettings ? [{ key: 'settings', title: vi.settings, description: vi.settingsDesc }] : []),
  ];
  const matches = pages.filter(page => normalize(page.title).includes(normalize(query.trim())));
  function open(key: string) { onClose(); onNavigate(key); }
  return <Modal title={vi.quickNavigation} onClose={onClose}>
    <div className="navigation-search">
      <div className="navigation-search-input"><Search size={21}/><input autoFocus role="combobox" aria-expanded="true" aria-autocomplete="list" aria-activedescendant={matches[selected] ? `navigate-${matches[selected].key}` : undefined} aria-label={vi.navigationSearch} placeholder={vi.navigationSearch} value={query} aria-controls="navigation-results" onChange={event => { setQuery(event.target.value); setSelected(0); }} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setSelected(current => matches.length ? (current + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length : 0); }
        if (event.key === 'Enter' && matches[selected]) { event.preventDefault(); open(matches[selected].key); }
      }}/></div>
      <p className="navigation-search-hint">{vi.quickNavigationHint}</p>
      <div id="navigation-results" role="listbox" aria-label={vi.quickNavigation} className="navigation-results">{matches.map((page, index) => <button key={page.key} id={`navigate-${page.key}`} role="option" aria-selected={index === selected} tabIndex={-1} className={index === selected ? 'highlighted' : ''} onMouseEnter={() => setSelected(index)} onClick={() => open(page.key)}><span><strong>{page.title}</strong><small>{page.description}</small></span><ArrowUpRight size={18}/></button>)}</div>{!matches.length && <Empty filtered/>}
    </div>
    <div className="navigation-search-footer"><span><kbd>↑</kbd><kbd>↓</kbd> {vi.navigateHint}</span><span><kbd>Enter</kbd> {vi.openHint}</span><span><kbd>Esc</kbd> {vi.closeHint}</span></div>
  </Modal>;
}
