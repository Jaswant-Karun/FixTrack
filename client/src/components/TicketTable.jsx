import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Card, EmptyState, formatDate, PriorityBadge, StatusBadge } from "./ui";

export default function TicketTable({ tickets, admin = false, emptyTitle = "No requests yet", emptyDescription = "New requests will appear here." }) {
  if (!tickets.length) {
    return <Card><EmptyState title={emptyTitle} description={emptyDescription} /></Card>;
  }
  return (
    <Card className="overflow-hidden">
      <div className="divide-y divide-slate-100 md:hidden">
        {tickets.map((ticket) => {
          const detailsPath = admin ? `/admin/tickets/${ticket._id}` : `/app/tickets/${ticket._id}`;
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
                  <StatusBadge status={ticket.status} />
                  <PriorityBadge priority={ticket.priority} />
                </div>
                <span className="text-xs text-slate-500">{formatDate(ticket.updatedAt)}</span>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3.5">Request</th>
              {admin && <th className="px-5 py-3.5">Requester</th>}
              <th className="px-5 py-3.5">Category</th>
              <th className="px-5 py-3.5">Priority</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5">Updated</th>
              <th className="px-5 py-3.5"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tickets.map((ticket) => {
              const detailsPath = admin ? `/admin/tickets/${ticket._id}` : `/app/tickets/${ticket._id}`;
              return (
                <tr key={ticket._id} className="transition hover:bg-slate-50/80">
                  <td className="max-w-[22rem] px-5 py-4">
                    <Link to={detailsPath} className="block truncate font-semibold text-navy-950 hover:text-brand-700">{ticket.title}</Link>
                    <span className="mt-1 block text-xs text-slate-400">{ticket.ticketNumber}</span>
                  </td>
                  {admin && <td className="px-5 py-4 text-slate-600">{ticket.createdBy?.name || "—"}</td>}
                  <td className="px-5 py-4 text-slate-600">{ticket.category}</td>
                  <td className="px-5 py-4"><PriorityBadge priority={ticket.priority} /></td>
                  <td className="px-5 py-4"><StatusBadge status={ticket.status} /></td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(ticket.updatedAt)}</td>
                  <td className="px-5 py-4">
                    <Link to={detailsPath} aria-label={`Open ${ticket.ticketNumber}`} className="inline-flex rounded-lg p-2 text-slate-400 hover:bg-brand-50 hover:text-brand-700">
                      <ArrowUpRight className="h-4 w-4" />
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
