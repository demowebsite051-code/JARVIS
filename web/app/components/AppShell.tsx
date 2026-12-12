// Shared sidebar/topbar shell, extracted once a second and third real page
// needed the same CSS the Import page ported inline. Import page is left
// as-is (not refactored into this) to avoid touching already-verified,
// working code; every page built after this one should use AppShell.

const NAV_ITEMS = [
  { href: "/", key: "dashboard", label: "Dashboard" },
  { href: "/import", key: "import", label: "Bulk Import" },
  { href: "/cases", key: "cases", label: "All Cases" },
  { href: "/analysis", key: "analysis", label: "AI Analysis" },
  { href: "/reports", key: "reports", label: "Report Management" },
  { href: "/history", key: "history", label: "History & Logs" },
  { href: "/settings", key: "settings", label: "Settings" },
] as const;

export const SHELL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap');
  body{margin:0;background:#F8FAFC;color:#0F172A;font-family:'Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
  a{color:#4F46E5;text-decoration:none}
  a:hover{color:#4338CA}
  .page{display:flex;flex-wrap:wrap;min-height:100vh;width:100%}
  .sidebar{flex:0 0 250px;background:#0F172A;padding:26px 14px;display:flex;flex-direction:column;gap:4px;box-sizing:border-box}
  .brand{display:flex;align-items:center;gap:10px;padding:4px 10px 26px;font-family:'Plus Jakarta Sans',sans-serif}
  .brand-mark{width:34px;height:34px;border-radius:9px;background:#4F46E5;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:15px;flex:none}
  .brand-name{font-size:16px;font-weight:700;color:#fff;line-height:1.15}
  .brand-sub{font-size:11px;color:#64748B;font-weight:500}
  .navgroup{display:flex;flex-direction:column;gap:2px;margin-bottom:16px}
  .navitem{display:flex;align-items:center;gap:11px;padding:10px 12px;border-radius:8px;color:#94A3B8;font-size:13.5px;font-weight:500;text-decoration:none}
  .navitem:hover{background:#1E293B;color:#E2E8F0}
  .navitem.active{background:#1E293B;color:#fff}
  .sidefoot{margin-top:auto;border-top:1px solid #1E293B;padding-top:16px;display:flex;align-items:center;gap:10px}
  .avatar{width:32px;height:32px;border-radius:999px;background:#334155;color:#E2E8F0;font-size:12.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}
  .uname{font-size:13px;font-weight:600;color:#E2E8F0}
  .urole{font-size:11px;color:#64748B}
  .main{flex:999 1 560px;min-width:0;padding:40px 48px 64px;box-sizing:border-box}
  .topbar{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:22px}
  .h1{font-size:25px;font-weight:700;color:#0F172A;margin:0 0 6px;font-family:'Plus Jakarta Sans',sans-serif}
  .sub{font-size:14px;color:#64748B;margin:0;max-width:560px}
  .live{display:inline-flex;align-items:center;gap:7px;background:#ECFDF5;color:#047857;border:1px solid #A7F3D0;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
  .live-dot{width:6px;height:6px;border-radius:999px;background:#059669}
  .card{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:0;box-shadow:0 1px 2px rgba(15,23,42,.04);box-sizing:border-box;overflow:hidden}
  .filterbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:16px 18px;border-bottom:1px solid #E2E8F0}
  .input{border:1px solid #CBD5E1;border-radius:8px;padding:8px 12px;font-size:13px;color:#1E293B;font-family:inherit}
  .select{border:1px solid #CBD5E1;border-radius:8px;padding:8px 10px;font-size:12.5px;color:#334155;font-family:inherit;background:#fff}
  .tablewrap{overflow-x:auto}
  table.t{width:100%;min-width:1000px;border-collapse:separate;border-spacing:0}
  .t thead th{background:#F8FAFC;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#64748B;padding:11px 14px;border-bottom:1px solid #E2E8F0;font-weight:700}
  .t tbody td{padding:13px 14px;font-size:13px;color:#1E293B;border-bottom:1px solid #F1F5F9;vertical-align:top}
  .t tbody tr:last-child td{border-bottom:none}
  .t tbody tr:hover td{background:#FAFBFF}
  .bizname{font-weight:600;color:#0F172A;margin:0 0 2px;font-size:13px}
  .bizsub{font-size:11.5px;color:#94A3B8}
  .snippet{font-size:12.5px;color:#475569;max-width:260px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .urlcell{font-size:12px;color:#4F46E5;font-weight:600;max-width:150px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .badge{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:6px;font-size:11.5px;font-weight:600;white-space:nowrap;margin:1px 0}
  .dot{width:6px;height:6px;border-radius:999px;background:currentColor}
  .b-strong{background:#FEF2F2;color:#B91C1C}
  .b-possible{background:#FFFBEB;color:#B45309}
  .b-insufficient{background:#F1F5F9;color:#475569}
  .b-none{background:#F0FDF4;color:#15803D}
  .b-awaiting{background:#EEF2FF;color:#4338CA}
  .b-approved{background:#ECFDF5;color:#047857}
  .b-rejected{background:#FEF2F2;color:#B91C1C}
  .b-hold{background:#F1F5F9;color:#475569}
  .b-queued{background:#EFF6FF;color:#1D4ED8}
  .b-failed{background:#FEF2F2;color:#B91C1C}
  .b-notstarted{background:#F8FAFC;color:#94A3B8;border:1px solid #E2E8F0}
  .catchip{display:inline-block;font-size:11px;color:#334155;background:#F1F5F9;border-radius:5px;padding:2px 7px;margin:0 3px 3px 0;font-weight:600}
  .b-testmode{background:#FFFBEB;color:#92400E;border:1px solid #F59E0B;font-weight:700}
  .testmodebanner{background:#FFFBEB;border:1.5px solid #F59E0B;border-radius:8px;padding:12px 16px;font-size:12.5px;line-height:1.5;color:#92400E;font-weight:500}
  .viewbtn{font-size:12px;font-weight:700;color:#4F46E5;border:1px solid #E0E7FF;background:#EEF2FF;padding:6px 12px;border-radius:7px;white-space:nowrap}
  .btn{font-size:13px;font-weight:600;padding:9px 16px;border-radius:8px;border:1px solid transparent;cursor:pointer;font-family:inherit}
  .btn-primary{background:#4F46E5;color:#fff}
  .btn-primary:disabled{background:#C7D2FE;cursor:not-allowed}
  .btn-secondary{background:#fff;color:#334155;border-color:#CBD5E1}
  .btn-secondary:disabled{opacity:.6;cursor:not-allowed}
  .forminput{border:1px solid #CBD5E1;border-radius:8px;padding:9px 12px;font-size:13.5px;color:#1E293B;font-family:inherit;box-sizing:border-box}
  .pagefoot{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-top:1px solid #E2E8F0}
  .quote{background:#F8FAFC;border-left:3px solid #CBD5E1;padding:10px 14px;font-size:13px;color:#1E293B;font-style:italic;border-radius:0 6px 6px 0;margin:6px 0}
  .fieldlabel{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#94A3B8;font-weight:700;margin:0 0 4px}
  .findingcard{border:1px solid #E2E8F0;border-radius:10px;padding:16px;margin-bottom:12px}
  .errtext{color:#B91C1C;font-size:13px}
  .section-label{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#64748B;margin:0 0 12px}
  .grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
  .grid5{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
  .stat{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;gap:9px;box-sizing:border-box}
  .stat-top{display:flex;align-items:center;justify-content:space-between}
  .stat-label{font-size:11.5px;color:#64748B;font-weight:600}
  .stat-icon{width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;flex:none}
  .stat-dot{width:8px;height:8px;border-radius:999px}
  .stat-value{font-size:24px;font-weight:700;color:#0F172A}
  .stat-foot{font-size:11.5px;color:#94A3B8}
  .row2{display:flex;gap:16px;flex-wrap:wrap}
  .col-main{flex:1 1 580px;min-width:0}
  .col-side{flex:1 1 360px;min-width:0}
  .plaincard{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:22px;box-shadow:0 1px 2px rgba(15,23,42,.04);box-sizing:border-box}
  .funnel-row{display:flex;align-items:center;gap:14px;padding:9px 0}
  .funnel-label{flex:0 0 190px;font-size:13px;color:#334155;font-weight:600}
  .funnel-track{flex:1 1 auto;height:10px;background:#F1F5F9;border-radius:999px;overflow:hidden}
  .funnel-fill{height:100%;border-radius:999px;background:#4F46E5}
  .funnel-count{flex:0 0 56px;text-align:right;font-size:13px;font-weight:700;color:#0F172A}
  .qlist{display:flex;flex-direction:column}
  .qitem{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 0;border-bottom:1px solid #F1F5F9}
  .qitem:last-child{border-bottom:none}
  .qbiz{font-size:13.5px;font-weight:600;color:#0F172A;margin:0 0 3px}
  .qmeta{font-size:12px;color:#64748B;margin:0}
  .viewlink{font-size:12.5px;font-weight:700;color:#4F46E5;white-space:nowrap}
  .chip{font-size:12.5px;font-weight:600;color:#475569;background:#fff;border:1px solid #E2E8F0;border-radius:999px;padding:7px 13px;text-decoration:none;display:inline-block}
  .chip.active{background:#0F172A;color:#fff;border-color:#0F172A}
  .chip:hover{color:#0F172A}
  .chip.active:hover{color:#fff}
  .logrow{display:flex;gap:14px;align-items:flex-start;padding:16px 22px;border-bottom:1px solid #F1F5F9}
  .logrow:last-child{border-bottom:none}
  .logtype{flex:0 0 108px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;padding:4px 0}
  .t-import{color:#4338CA}.t-analysis{color:#0E7490}.t-decision{color:#B45309}.t-submission{color:#1D4ED8}.t-status{color:#15803D}
  .logbody{flex:1 1 auto;min-width:0}
  .logtext{font-size:13.5px;color:#1E293B;margin:0 0 3px;line-height:1.5}
  .logtext b{font-weight:700;color:#0F172A}
  .logmeta{font-size:11.5px;color:#94A3B8}
  .logtime{flex:0 0 120px;text-align:right;font-size:12px;color:#94A3B8;white-space:nowrap}
`;

export function NavLink({ item, active }: { item: (typeof NAV_ITEMS)[number]; active: string }) {
  return (
    <a href={item.href} className={`navitem${item.key === active ? " active" : ""}`}>
      {item.label}
    </a>
  );
}

export function Sidebar({ active }: { active: string }) {
  return (
    <div className="sidebar">
      <div className="brand">
        <div className="brand-mark">J</div>
        <div>
          <div className="brand-name">JARVIS AI</div>
          <div className="brand-sub">Review Investigation</div>
        </div>
      </div>
      <div className="navgroup">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.key} item={item} active={active} />
        ))}
      </div>
      <div className="sidefoot">
        <div className="avatar">MC</div>
        <div>
          <div className="uname">M. Chen</div>
          <div className="urole">Senior Investigator</div>
        </div>
      </div>
    </div>
  );
}

export function Topbar({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="topbar">
      <div>
        <h1 className="h1">{title}</h1>
        <p className="sub">{subtitle}</p>
      </div>
      <span className="live">
        <span className="live-dot" />
        Live — connected to Supabase
      </span>
    </div>
  );
}

export function AppShell({
  active,
  title,
  subtitle,
  children,
}: {
  active: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <style>{SHELL_CSS}</style>
      <div className="page">
        <Sidebar active={active} />
        <div className="main">
          <Topbar title={title} subtitle={subtitle} />
          {children}
        </div>
      </div>
    </>
  );
}
