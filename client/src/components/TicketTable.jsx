import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Card, EmptyState, formatDate, MajorIncidentBadge, PriorityBadge, SeverityBadge, SlaBadge, SlaCountdown, StatusBadge } from "./ui";

export default function TicketTable({
  tickets,
  admin = false,
  detailBase = null,
  emptyTitle = "No requests yet",
  emptyDescription = "New requests will appear here.",
  emptyAction = null,
}) {
  const resolvedBase = detailBase || (admin ? "/admin/tickets" : "/app/tickets");
  if (!tickets.length) {
    return <Card><EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} /></Card>;
  }
  return (
    <Card className="overflow-hidden">
      <div className="divide-y divide-slate-100 md:hidden">
        {tickets.map((ticket) => {
          const detailsPath = `${resolvedBase}/${ticket._id}`;
          return (
            <Link key={ticket._id} to={detailsPath} className="block p-4 transition hover:bg-slate-50/80">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-navy-950">{ticket.title}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {ticket.ticketNumber} · {ticket.category}
                    {admin && ticket.createdBy?.name ? ` · ${ticket.createdBy.name}` : ""}
                  </p>
                </div>
                <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {ticket.isMajorIncident && <MajorIncidentBadge />}
                  {ticket.severity && <SeverityBadge severity={ticket.severity} />}
                  <StatusBadge status={ticket.status} />
                  <PriorityBadge priority={ticket.priority} />
                  {ticket.slaSnapshot && <SlaBadge status={ticket.slaSnapshot.overallStatus} />}
                </div>
                <span className="text-xs text-slate-500">{formatDate(ticket.updatedAt)}</span>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3.5">Ticket ID</th>
              <th className="px-5 py-3.5">Title</th>
              {admin && <th className="px-5 py-3.5">Requester</th>}
              <th className="px-5 py-3.5">Category</th>
              <th className="px-5 py-3.5">Priority</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5">SLA</th>
              <th className="px-5 py-3.5">Created</th>
              <th className="px-5 py-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tickets.map((ticket) => {
              const detailsPath = `${resolvedBase}/${ticket._id}`;
              return (
                <tr key={ticket._id} className="transition hover:bg-slate-50/80">
                  <td className="whitespace-nowrap px-5 py-4 font-mono text-xs font-semibold text-slate-600">
                    <Link to={detailsPath} className="hover:text-brand-700">{ticket.ticketNumber}</Link>
                  </td>
                  <td className="max-w-[20rem] px-5 py-4">
                    <div className="flex items-center gap-2">
                      <Link to={detailsPath} className="truncate font-semibold text-navy-950 hover:text-brand-700">{ticket.title}</Link>
                      {ticket.isMajorIncident && <MajorIncidentBadge />}
                    </div>
                  </td>
                  {admin && <td className="px-5 py-4 text-slate-600">{ticket.createdBy?.name || "—"}</td>}
                  <td className="px-5 py-4 text-slate-600">{ticket.category}</td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ticket.severity && <SeverityBadge severity={ticket.severity} />}
                      <PriorityBadge priority={ticket.priority} />
                    </div>
                  </td>
                  <td className="px-5 py-4"><StatusBadge status={ticket.status} /></td>
                  <td className="px-5 py-4">
                    {ticket.slaSnapshot ? (
                      <div className="flex flex-col items-start gap-1">
                        <SlaBadge status={ticket.slaSnapshot.overallStatus} />
                        <SlaCountdown
                          metric={ticket.slaSnapshot.resolution}
                          evaluatedAt={ticket.slaSnapshot.evaluatedAt}
                          isPaused={ticket.slaSnapshot.isPaused}
                          compact
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(ticket.createdAt || ticket.updatedAt)}</td>
                  <td className="px-5 py-4 text-right">
                    <Link to={detailsPath} aria-label={`Open ${ticket.ticketNumber}`} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                      Open <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
