import { useCallback, useEffect, useState } from 'react';
import { api, del, get, post, put } from './services/api.js';

const NAV = [
  { id: 'dashboard', label: 'Overview', icon: '▦', group: 'Workspace' },
  { id: 'projects', label: 'Projects', icon: '▣', group: 'Workspace' },
  { id: 'analyzer', label: 'Requirement analyzer', icon: '✳', group: 'Workspace' },
  { id: 'requirements', label: 'All requirements', icon: '☷', group: 'Manage' },
  { id: 'reports', label: 'Reports', icon: '▤', group: 'Manage' },
  { id: 'settings', label: 'Settings', icon: '⚙', group: 'Manage' },
];
const PRIORITIES = ['Must Have', 'Should Have', 'Could Have', "Won't Have"];
const CATEGORIES = ['Functional', 'Non-Functional', 'Business'];
const initialItems = () => [{ title: '', description: '' }];

function App() {
  const [page, setPage] = useState('dashboard');
  const [dashboard, setDashboard] = useState(null);
  const [projects, setProjects] = useState([]);
  const [requirements, setRequirements] = useState([]);
  const [health, setHealth] = useState(null);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState([]);
  const [filters, setFilters] = useState({ search: '', project_id: '', category: '', priority: '' });
  const [items, setItems] = useState(initialItems);
  const [selectedProject, setSelectedProject] = useState('');
  const [analysis, setAnalysis] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);

  const flash = useCallback((message) => { setToast(message); window.setTimeout(() => setToast(''), 3800); }, []);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, p, h] = await Promise.all([get('/dashboard'), get('/projects'), get('/health')]);
      setDashboard(d); setProjects(p); setHealth(h);
      const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
      setRequirements(await get(`/requirements${query.size ? `?${query}` : ''}`));
    } catch (e) { flash(e.message); }
    finally { setLoading(false); }
  }, [filters, flash]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = window.setTimeout(() => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    get(`/requirements${query.size ? `?${query}` : ''}`).then(setRequirements).catch(() => {});
  }, 180); return () => window.clearTimeout(t); }, [filters]);
  useEffect(() => { if (!selectedProject && projects.length) setSelectedProject(String(projects[0].project_id)); }, [projects, selectedProject]);

  const nav = (target) => { setPage(target); setModal(null); if (target === 'analyzer') { setAnalysis([]); setItems(initialItems()); } };
  const saveProject = async (event) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const payload = { project_name: form.get('project_name'), description: form.get('description') };
    try { editing ? await put(`/projects/${editing.project_id}`, payload) : await post('/projects', payload); setModal(null); setEditing(null); flash(editing ? 'Project updated' : 'Project created'); await load(); }
    catch (e) { flash(e.message); }
  };
  const saveRequirement = async (event) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const payload = { title: form.get('title'), description: form.get('description'), project_id: form.get('project_id') };
    try { await put(`/requirements/${editing.requirement_id}`, payload); setModal(null); setEditing(null); flash('Requirement updated. Description history saved.'); await load(); }
    catch (e) { flash(e.message); }
  };
  const removeProject = async (project) => {
    if (!window.confirm(`Delete “${project.project_name}” and all its requirements?`)) return;
    try { await del(`/projects/${project.project_id}`); flash('Project deleted'); await load(); } catch (e) { flash(e.message); }
  };
  const removeRequirement = async (req) => {
    if (!window.confirm(`Delete REQ-${String(req.requirement_id).padStart(4, '0')}?`)) return;
    try { await del(`/requirements/${req.requirement_id}`); flash('Requirement deleted'); await load(); } catch (e) { flash(e.message); }
  };
  const runAnalysis = async () => {
    const valid = items.filter((x) => x.title.trim() && x.description.trim());
    if (!valid.length) return flash('Add a title and description before analyzing.');
    setAnalyzing(true); setAnalysis([]);
    try { const result = await post('/analyze', { requirements: valid }); setAnalysis(result.results); flash(`Analyzed ${result.results.length} requirement${result.results.length === 1 ? '' : 's'}`); }
    catch (e) { flash(e.message); }
    finally { setAnalyzing(false); }
  };
  const saveAnalysis = async (result) => {
    if (!selectedProject) return flash('Create or select a project first.');
    try { await post('/requirements', { project_id: selectedProject, title: result.title, description: result.description, analysis: result.analysis });
      setAnalysis((old) => old.filter((x) => x !== result)); flash('Analyzed requirement saved'); await load(); }
    catch (e) { flash(e.message); }
  };
  const openHistory = async (req) => { try { setEditing(req); setHistory(await get(`/requirements/${req.requirement_id}/history`)); setModal('history'); } catch (e) { flash(e.message); } };
  const exportCsv = async () => { try { const response = await api('/reports/requirements.csv'); const blob = await response.blob(); const href = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = href; anchor.download = 'requirement-analysis-report.csv'; anchor.click(); URL.revokeObjectURL(href); flash('CSV report downloaded'); } catch (e) { flash(e.message); } };
  const projectName = (id) => projects.find((x) => String(x.project_id) === String(id))?.project_name || 'Select a project';

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><span>r</span><i /></div><div><strong>reqwise</strong><small>REQUIREMENTS STUDIO</small></div></div>
      <div className="workspace-switch"><div className="workspace-avatar">A</div><div><b>Academic workspace</b><small>Free plan</small></div><span className="chevron">⌄</span></div>
      {['Workspace', 'Manage'].map((group) => <div className="nav-group" key={group}><span className="nav-caption">{group}</span>{NAV.filter((x) => x.group === group).map((item) => <button key={item.id} className={`nav-link ${page === item.id ? 'active' : ''}`} onClick={() => nav(item.id)}><span className="nav-icon">{item.icon}</span>{item.label}{item.id === 'requirements' && <span className="nav-count">{dashboard?.total_requirements ?? '—'}</span>}</button>)}</div>)}
      <div className="sidebar-spacer" />
      <div className="sidebar-tip"><span className="tip-spark">✳</span><b>Make every requirement count</b><p>Good requirements make better software. Start with clear intent.</p><button onClick={() => nav('analyzer')}>Analyze a requirement <span>↗</span></button></div>
      <div className="profile"><div className="profile-avatar">R</div><div><b>Project workspace</b><small>Software engineering</small></div><button title="Settings" onClick={() => nav('settings')}>•••</button></div>
    </aside>

    <main className="main-shell">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{NAV.find((n) => n.id === page)?.label || 'Overview'}</b></div><div className="top-actions"><div className="live-status"><i className={health?.gemini_configured ? 'online' : 'offline'} />{health?.gemini_configured ? 'Gemini connected' : 'Gemini setup needed'}</div><button className="icon-button" title="Refresh data" onClick={load}>↻</button><div className="top-avatar">R</div></div></header>
      <div className="page-content">
        {loading && !dashboard ? <div className="loading-state"><span className="spinner" />Connecting to your workspace…</div> : <>
          {page === 'dashboard' && <Dashboard dashboard={dashboard} requirements={requirements} nav={nav} openRequirement={(r) => { setEditing(r); setModal('view'); }} />}
          {page === 'projects' && <Projects projects={projects} onCreate={() => { setEditing(null); setModal('project'); }} onEdit={(p) => { setEditing(p); setModal('project'); }} onDelete={removeProject} />}
          {page === 'analyzer' && <Analyzer items={items} setItems={setItems} selectedProject={selectedProject} setSelectedProject={setSelectedProject} projects={projects} analysis={analysis} runAnalysis={runAnalysis} analyzing={analyzing} saveAnalysis={saveAnalysis} />}
          {page === 'requirements' && <Requirements requirements={requirements} projects={projects} filters={filters} setFilters={setFilters} onEdit={(r) => { setEditing(r); setModal('requirement'); }} onDelete={removeRequirement} onHistory={openHistory} onView={(r) => { setEditing(r); setModal('view'); }} nav={nav} />}
          {page === 'reports' && <Reports dashboard={dashboard} requirements={requirements} exportCsv={exportCsv} />}
          {page === 'settings' && <Settings health={health} projects={projects} nav={nav} />}
        </>}
      </div>
    </main>
    {toast && <div className="toast"><span>✳</span>{toast}<button onClick={() => setToast('')}>×</button></div>}
    {modal && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) { setModal(null); setEditing(null); } }}>
      {modal === 'project' && <div className="modal"><ModalHead title={editing ? 'Edit project' : 'New project'} close={() => { setModal(null); setEditing(null); }} /><form onSubmit={saveProject} className="modal-form"><label>Project name<input name="project_name" required maxLength="120" defaultValue={editing?.project_name || ''} placeholder="e.g. Campus Connect" /></label><label>Description <span className="optional">Optional</span><textarea name="description" rows="4" maxLength="2000" defaultValue={editing?.description || ''} placeholder="What is this project building?" /></label><div className="modal-actions"><button type="button" className="button button-light" onClick={() => setModal(null)}>Cancel</button><button className="button button-primary">{editing ? 'Save changes' : 'Create project'}</button></div></form></div>}
      {modal === 'requirement' && <div className="modal"><ModalHead title="Edit requirement" subtitle={`REQ-${String(editing?.requirement_id).padStart(4, '0')}`} close={() => { setModal(null); setEditing(null); }} /><form onSubmit={saveRequirement} className="modal-form"><label>Project<select name="project_id" defaultValue={editing?.project_id}>{projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_name}</option>)}</select></label><label>Requirement title<input name="title" required maxLength="160" defaultValue={editing?.title} /></label><label>Description<textarea name="description" required maxLength="5000" rows="5" defaultValue={editing?.description} /></label><p className="helper-note">Changing the description adds a timestamped entry to requirement history.</p><div className="modal-actions"><button type="button" className="button button-light" onClick={() => setModal(null)}>Cancel</button><button className="button button-primary">Save requirement</button></div></form></div>}
      {modal === 'history' && <div className="modal"><ModalHead title="Requirement history" subtitle={`REQ-${String(editing?.requirement_id).padStart(4, '0')} · ${editing?.title}`} close={() => setModal(null)} /><div className="history-list">{history.length ? history.map((h) => <div className="history-entry" key={h.history_id}><span className="history-dot" /><div><b>{new Date(`${h.changed_at.replace(' ', 'T')}Z`).toLocaleString()}</b><small>Updated description</small><p><strong>Previous:</strong> {h.old_description}</p><p><strong>Updated:</strong> {h.new_description}</p></div></div>) : <Empty title="No edits yet" text="Description changes will be listed here." />}</div></div>}
      {modal === 'view' && <div className="modal detail-modal"><ModalHead title={editing?.title} subtitle={`REQ-${String(editing?.requirement_id).padStart(4, '0')} · ${editing?.project_name}`} close={() => setModal(null)} /><div className="detail-body"><div className="detail-badges"><Badge value={editing?.category} /><Badge value={editing?.priority} /><Badge value={editing?.importance} /><Badge value={editing?.ambiguity_status} /></div><h4>Original requirement</h4><p>{editing?.description}</p>{editing?.improved_requirement && <><h4>Improved version</h4><p className="improved-box">{editing.improved_requirement}</p></>}{editing?.ambiguity_explanation && <><h4>Ambiguity analysis</h4><p>{editing.ambiguity_explanation}</p></>}{editing?.analysis_explanation && <><h4>Analysis reasoning</h4><p>{editing.analysis_explanation}</p></>}{editing?.recommendations?.length > 0 && <><h4>Recommendations</h4><ul>{editing.recommendations.map((x,i) => <li key={i}>{x}</li>)}</ul></>}</div><div className="modal-actions"><button className="button button-light" onClick={() => { setModal(null); openHistory(editing); }}>View history</button><button className="button button-primary" onClick={() => setModal('requirement')}>Edit requirement</button></div></div>}
    </div>}
  </div>;
}

function Dashboard({ dashboard, requirements, nav, openRequirement }) {
  const stats = [
    { label: 'Total projects', value: dashboard?.total_projects ?? 0, icon: '▣', tone: 'violet', caption: 'Across your workspace' },
    { label: 'Total requirements', value: dashboard?.total_requirements ?? 0, icon: '☷', tone: 'blue', caption: 'Tracked requirements' },
    { label: 'Functional', value: dashboard?.functional_requirements ?? 0, icon: '⌘', tone: 'teal', caption: 'Behavior & capabilities' },
    { label: 'Non-functional', value: dashboard?.non_functional_requirements ?? 0, icon: '◉', tone: 'amber', caption: 'Quality constraints' },
    { label: 'High importance', value: dashboard?.high_priority_requirements ?? 0, icon: '↟', tone: 'rose', caption: 'Critical or high level' },
  ];
  const categories = dashboard?.categories || {};
  const totalCategory = CATEGORIES.reduce((sum, key) => sum + (categories[key] || 0), 0) || 1;
  const colors = ['#7468e8', '#30b7a3', '#edaa50'];
  let offset = 0;
  const donutParts = CATEGORIES.map((name, i) => { const value = categories[name] || 0; const length = value / totalCategory * 251; const part = { name, value, color: colors[i], dash: `${length} ${251 - length}`, offset }; offset += length; return part; });
  const priorities = dashboard?.priorities || {};
  const maxPriority = Math.max(1, ...PRIORITIES.map((p) => priorities[p] || 0));
  const visibleRecent = dashboard?.recent_activity || requirements.slice(0, 5);
  return <>
    <div className="welcome-row"><div><span className="eyebrow"><i /> YOUR REQUIREMENTS, AT A GLANCE</span><h1>Good morning, <em>builder.</em> <span className="wave">✳</span></h1><p>Turn ideas into clear, actionable software requirements.</p></div><button className="button button-primary" onClick={() => nav('analyzer')}><span>✳</span> Analyze requirement</button></div>
    <section className="stats-grid">{stats.map((s) => <div className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><i className={`stat-icon ${s.tone}`}>{s.icon}</i></div><div className="stat-value">{s.value}</div><div className="stat-caption"><span className={`stat-dot ${s.tone}`} />{s.caption}</div></div>)}</section>
    <div className="dashboard-grid"><section className="panel priority-panel"><PanelHeader title="Priority distribution" subtitle="MoSCoW breakdown across your requirements" extra={<span className="panel-tag">All projects</span>} /><div className="priority-bars">{PRIORITIES.map((p, i) => <div className="priority-row" key={p}><div className="priority-label"><i className={`priority-dot p${i}`} />{p}<b>{priorities[p] || 0}</b></div><div className="bar-track"><div className={`bar-fill p${i}`} style={{ width: `${(priorities[p] || 0) / maxPriority * 100}%` }} /></div></div>)}</div><button className="text-link" onClick={() => nav('requirements')}>View all requirements <span>→</span></button></section>
      <section className="panel category-panel"><PanelHeader title="Requirement types" subtitle="Classification overview" /><div className="donut-area"><div className="donut"><svg viewBox="0 0 100 100" aria-label="Requirement category distribution"><circle cx="50" cy="50" r="40" fill="none" stroke="#f0f1f6" strokeWidth="12" />{donutParts.map((p) => <circle key={p.name} cx="50" cy="50" r="40" fill="none" stroke={p.color} strokeWidth="12" strokeDasharray={p.dash} strokeDashoffset={-p.offset} transform="rotate(-90 50 50)" />)}</svg><div className="donut-center"><b>{totalCategory === 1 && !Object.keys(categories).length ? 0 : totalCategory}</b><span>analyzed</span></div></div><div className="category-legend">{donutParts.map((p) => <div key={p.name}><i style={{ background: p.color }} /><span>{p.name}</span><b>{p.value}</b></div>)}</div></div></section></div>
    <section className="panel recent-panel"><PanelHeader title="Recent requirements" subtitle="Latest updates in your workspace" extra={<button className="text-link" onClick={() => nav('requirements')}>See all <span>→</span></button>} /><RequirementTable requirements={visibleRecent.slice(0, 5)} onView={openRequirement} compact /></section>
  </>;
}

function Projects({ projects, onCreate, onEdit, onDelete }) {
  return <><PageHeading eyebrow="ORGANIZE YOUR WORK" title="Projects" text="Keep every requirement connected to the product it belongs to." action={<button className="button button-primary" onClick={onCreate}><span>＋</span> New project</button>} />
    {projects.length ? <div className="project-grid">{projects.map((p, i) => <article className="project-card" key={p.project_id}><div className="project-top"><div className={`project-icon tone-${i % 4}`}>{p.project_name.slice(0,1).toUpperCase()}</div><button className="more-button" onClick={() => onEdit(p)}>•••</button></div><h3>{p.project_name}</h3><p>{p.description || 'No description yet.'}</p><div className="project-meta"><span>☷ {p.requirement_count} requirements</span><span>{formatDate(p.created_at)}</span></div><div className="project-actions"><button onClick={() => onEdit(p)}>Edit project</button><button onClick={() => onDelete(p)}>Delete</button></div></article>)}</div> : <Empty title="Your workspace is ready" text="Create a project to start organizing your requirements." action={<button className="button button-primary" onClick={onCreate}>Create your first project</button>} />}
  </>;
}

function Analyzer({ items, setItems, selectedProject, setSelectedProject, projects, analysis, runAnalysis, analyzing, saveAnalysis }) {
  const update = (i, field, value) => setItems((prev) => prev.map((item, n) => n === i ? { ...item, [field]: value } : item));
  return <><PageHeading eyebrow="AI-ASSISTED WORKSPACE" title="Requirement analyzer" text="Get a sharper read on clarity, priority, and quality before work begins." /><div className="analyzer-layout"><section className="panel analyzer-input"><div className="section-title"><div><h3>Analyze requirements</h3><p>Add one requirement or a small batch of up to ten.</p></div><span className="step-pill">01 <i>/</i> 02</span></div><label className="field-label">Project<select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)}><option value="">Choose a project</option>{projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_name}</option>)}</select></label>
    <div className="requirements-compose">{items.map((item, i) => <div className="compose-item" key={i}><div className="compose-heading"><span>Requirement {String(i+1).padStart(2, '0')}</span>{items.length > 1 && <button className="remove-item" onClick={() => setItems((old) => old.filter((_,n) => n !== i))}>Remove ×</button>}</div><input maxLength="160" value={item.title} onChange={(e) => update(i, 'title', e.target.value)} placeholder="Give your requirement a clear title" aria-label="Requirement title" /><textarea maxLength="5000" rows="4" value={item.description} onChange={(e) => update(i, 'description', e.target.value)} placeholder="As a student, I want to view my timetable so that I can plan my day…" aria-label="Requirement description" /></div>)}</div>
    {items.length < 10 && <button className="add-requirement" onClick={() => setItems((old) => [...old, { title: '', description: '' }])}>＋ Add another requirement</button>}
    <div className="analysis-note"><span>✳</span><p>Gemini reviews each requirement independently. Analysis is saved only when you choose <b>Save to project</b>.</p></div><button className="button button-primary analyze-button" onClick={runAnalysis} disabled={analyzing || !projects.length}>{analyzing ? <><span className="spinner light" />Analyzing with Gemini…</> : <>✳ Analyze {items.length > 1 ? `${items.length} requirements` : 'requirement'} <span>→</span></>}</button>
    </section><aside className="analyzer-aside"><div className="aside-visual"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><span className="visual-spark s1">✳</span><span className="visual-spark s2">✦</span><div className="visual-core">✳</div><div className="floating-label label-one">Clarity <b>↗</b></div><div className="floating-label label-two">Priority <b>✓</b></div></div><h3>Built for better requirements</h3><p>Turn fuzzy ideas into requirements your team can understand, prioritize, and build with confidence.</p><div className="capability-list"><span><i>✓</i> Spot ambiguity and missing detail</span><span><i>✓</i> Prioritize with MoSCoW reasoning</span><span><i>✓</i> Generate a measurable rewrite</span></div></aside></div>
    {analysis.length > 0 && <section className="analysis-results"><div className="result-heading"><div><span className="eyebrow"><i /> ANALYSIS COMPLETE</span><h2>Review your results</h2><p>Review each recommendation, then save it to a project.</p></div><span className="result-count">{analysis.length} result{analysis.length === 1 ? '' : 's'}</span></div>{analysis.map((result, i) => <AnalysisCard key={`${result.title}-${i}`} index={i} result={result} onSave={() => saveAnalysis(result)} />)}</section>}
  </>;
}

function AnalysisCard({ result, onSave, index }) {
  const a = result.analysis;
  return <article className="panel analysis-card"><div className="analysis-card-head"><div><span className="req-id">DRAFT ANALYSIS {String(index + 1).padStart(2, '0')}</span><h3>{result.title}</h3></div><button className="button button-primary button-small" onClick={onSave}>Save to project <span>↗</span></button></div><div className="detail-badges"><Badge value={a.category} /><Badge value={a.priority} /><Badge value={a.importance} /></div><div className="analysis-columns"><div><h4>Classification</h4><p>{a.classification_explanation}</p><h4>Why this priority</h4><p>{a.priority_reasoning}</p></div><div><h4>Ambiguity review <Badge value={a.ambiguity_status} /></h4><p>{a.ambiguity_explanation}</p>{a.recommendations.length > 0 && <ul>{a.recommendations.map((r,i) => <li key={i}>{r}</li>)}</ul>}</div></div><div className="rewrite-grid"><div><span>ORIGINAL</span><p>{result.description}</p></div><div><span>✳ IMPROVED REQUIREMENT</span><p>{a.improved_requirement}</p></div></div></article>;
}

function Requirements({ requirements, projects, filters, setFilters, onEdit, onDelete, onHistory, onView, nav }) {
  return <><PageHeading eyebrow="REQUIREMENT LIBRARY" title="All requirements" text="Search, filter, review, and maintain your project requirements." action={<button className="button button-primary" onClick={() => nav('analyzer')}><span>✳</span> New analysis</button>} /><section className="panel table-panel"><div className="table-toolbar"><div className="search-box"><span>⌕</span><input placeholder="Search title, description or ID…" value={filters.search} onChange={(e) => setFilters((x) => ({ ...x, search: e.target.value }))} /><kbd>⌘ K</kbd></div><div className="filter-row"><select aria-label="Filter by project" value={filters.project_id} onChange={(e) => setFilters((x) => ({ ...x, project_id: e.target.value }))}><option value="">All projects</option>{projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_name}</option>)}</select><select aria-label="Filter by category" value={filters.category} onChange={(e) => setFilters((x) => ({ ...x, category: e.target.value }))}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select><select aria-label="Filter by priority" value={filters.priority} onChange={(e) => setFilters((x) => ({ ...x, priority: e.target.value }))}><option value="">All priorities</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div></div><RequirementTable requirements={requirements} onView={onView} onEdit={onEdit} onDelete={onDelete} onHistory={onHistory} /></section><div className="table-footer"><span>Showing <b>{requirements.length}</b> requirement{requirements.length === 1 ? '' : 's'}</span><span>History is recorded when descriptions change</span></div></>;
}

function RequirementTable({ requirements, onView, onEdit, onDelete, onHistory, compact = false }) {
  if (!requirements?.length) return <Empty title="Nothing to show yet" text="Analyze and save your first requirement to see it here." action={!compact && <button className="button button-light" onClick={() => {}}>Ready when you are</button>} />;
  return <div className="table-scroll"><table className="requirements-table"><thead><tr><th>REQUIREMENT</th><th>PROJECT</th><th>TYPE</th><th>PRIORITY</th><th>AMBIGUITY</th><th>UPDATED</th><th></th></tr></thead><tbody>{requirements.map((r) => <tr key={r.requirement_id}><td><button className="requirement-title" onClick={() => onView?.(r)}><span>REQ-{String(r.requirement_id).padStart(4, '0')}</span>{r.title}</button><small className="requirement-summary">{r.description}</small></td><td><span className="project-cell">{r.project_name}</span></td><td><Badge value={r.category} /></td><td><Badge value={r.priority} /></td><td><Badge value={r.ambiguity_status} /></td><td className="date-cell">{formatDate(r.updated_at)}</td><td><div className="row-actions"><button title="View details" onClick={() => onView?.(r)}>↗</button>{!compact && <><button title="Edit" onClick={() => onEdit?.(r)}>✎</button><button title="History" onClick={() => onHistory?.(r)}>◷</button><button title="Delete" onClick={() => onDelete?.(r)}>×</button></>}</div></td></tr>)}</tbody></table></div>;
}

function Reports({ dashboard, requirements, exportCsv }) {
  return <><PageHeading eyebrow="SHAREABLE INSIGHTS" title="Reports" text="Export your requirement register for project reviews and documentation." action={<button className="button button-primary" onClick={exportCsv}>↓ Download CSV</button>} /><div className="report-summary"><div className="report-intro panel"><span className="report-icon">▤</span><h2>Requirement analysis report</h2><p>One portable CSV with the project, requirement ID, original description, AI category and priority, ambiguity status, and improved wording.</p><button className="button button-primary" onClick={exportCsv}>↓ Export all requirements</button><small>Includes {requirements.length} requirement{requirements.length === 1 ? '' : 's'} across {dashboard?.total_projects || 0} projects</small></div><div className="report-metrics"><div className="panel"><span>Total records</span><b>{requirements.length}</b><small>Requirements in this workspace</small></div><div className="panel"><span>Analyzed</span><b>{requirements.filter((r) => r.category !== 'Unanalyzed').length}</b><small>With AI analysis attached</small></div><div className="panel"><span>Needs review</span><b>{requirements.filter((r) => r.ambiguity_status === 'Ambiguous').length}</b><small>Flagged as ambiguous</small></div></div></div><section className="panel report-preview"><PanelHeader title="Export preview" subtitle="Columns included in the CSV file" /><div className="export-columns">{['Requirement ID', 'Project', 'Title', 'Description', 'Category', 'Priority', 'Ambiguity status', 'Improved requirement'].map((c, i) => <span key={c}><i>{String(i+1).padStart(2,'0')}</i>{c}</span>)}</div></section></>;
}

function Settings({ health, projects, nav }) {
  return <><PageHeading eyebrow="WORKSPACE PREFERENCES" title="Settings" text="Configuration details and project workspace health." /><div className="settings-grid"><section className="panel settings-card"><PanelHeader title="AI provider" subtitle="Gemini powers requirement analysis" /><div className="settings-status"><i className={health?.gemini_configured ? 'online' : 'offline'} /><div><b>{health?.gemini_configured ? 'Gemini API key detected' : 'Gemini API key not configured'}</b><p>{health?.gemini_configured ? 'Analysis requests are ready to send from the Flask server.' : 'Add GEMINI_API_KEY in backend/.env, then restart the Flask server.'}</p></div></div><div className="settings-steps"><span><i>1</i> Copy <code>backend/.env.example</code> to <code>backend/.env</code></span><span><i>2</i> Add your Google AI Studio API key</span><span><i>3</i> Restart Flask to apply changes</span></div><a className="external-link" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get a Gemini API key <span>↗</span></a></section><section className="panel settings-card"><PanelHeader title="Workspace data" subtitle="A quick view of your current setup" /><div className="setting-line"><span>Database</span><b>SQLite · local</b></div><div className="setting-line"><span>Project count</span><b>{projects.length}</b></div><div className="setting-line"><span>Sample project</span><b>{projects.some((p) => p.project_name.includes('(Sample)')) ? 'Included' : 'Not present'}</b></div><button className="text-link" onClick={() => nav('projects')}>Manage projects <span>→</span></button></section></div></>;
}

function PageHeading({ eyebrow, title, text, action }) { return <div className="page-heading"><div><span className="eyebrow"><i />{eyebrow}</span><h1>{title}</h1><p>{text}</p></div>{action}</div>; }
function PanelHeader({ title, subtitle, extra }) { return <div className="panel-header"><div><h3>{title}</h3><p>{subtitle}</p></div>{extra}</div>; }
function Badge({ value }) { const normalized = (value || 'Unassigned').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z-]/g, ''); return <span className={`badge badge-${normalized}`}>{value || 'Unassigned'}</span>; }
function ModalHead({ title, subtitle, close }) { return <div className="modal-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button onClick={close}>×</button></div>; }
function Empty({ title, text, action }) { return <div className="empty-state"><div>☷</div><h3>{title}</h3><p>{text}</p>{action}</div>; }
function formatDate(value) { if (!value) return '—'; return new Date(`${value.replace(' ', 'T')}Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }

export default App;
