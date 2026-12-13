import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Pencil, Plus, Search, ThumbsDown, ThumbsUp } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Button, Card, EmptyState, ErrorState, Field, PageHeader, formatDate } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";

function ArticleCard({ article }) {
  return (
    <Link to={`/knowledge/articles/${article.slug}`} className="group block rounded-xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-brand-700">{article.category}</span>
        <span className="text-xs text-white">{formatDate(article.publishedAt || article.updatedAt)}</span>
      </div>
      <h2 className="mt-4 text-lg font-semibold text-white group-hover:text-brand-700">{article.title}</h2>
      <p className="mt-2 line-clamp-3 text-sm leading-6 text-white">{article.summary}</p>
      {article.tags?.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {article.tags.slice(0, 4).map((tag) => <span key={tag} className="rounded-md bg-slate-100 px-2 py-1 text-[11px] text-white">{tag}</span>)}
        </div>
      )}
    </Link>
  );
}

export function KnowledgeBasePage() {
  const { user } = useAuth();
  const [articles, setArticles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [search, setSearch] = useState("");
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError("");
    try {
      const [articleResponse, categoryResponse] = await Promise.all([
        api.get("/knowledge/articles", { params: { page, limit: 9, category, search } }),
        api.get("/knowledge/categories"),
      ]);
      setArticles(articleResponse.data.data.articles);
      setMeta(articleResponse.data.meta);
      setCategories(categoryResponse.data.data.categories);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [category, search]);
  useEffect(() => { load(1); }, [load]);
  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(searchValue.trim());
  };
  const hasFilters = Boolean(search || category);
  const canManageArticles = ["AGENT", "ADMIN"].includes(user?.role);
  const managementPath = user?.role === "ADMIN" ? "/admin/knowledge" : "/agent/knowledge";

  return (
    <>
      <PageHeader
        eyebrow="Self-service support"
        title="Knowledge base"
        description="Find clear answers and practical guides from the support team."
        titleClassName="text-white"
        descriptionClassName="text-white"
      />
      <Card className="mb-6 bg-gradient-to-br from-white to-blue-50/70 p-5 sm:p-7">
        <form onSubmit={submitSearch} className="flex flex-col gap-3 sm:flex-row">
          <Field label="Search articles" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Search a topic, issue, or keyword" className="flex-1" />
          <Button type="submit" className="sm:mt-[1.65rem]"><Search className="h-4 w-4" /> Search</Button>
        </form>
        {categories.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" aria-label="Article categories">
            <button type="button" onClick={() => setCategory("")} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!category ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>All categories</button>
            {categories.map((item) => (
              <button type="button" key={item} onClick={() => setCategory(item === category ? "" : item)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${category === item ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{item}</button>
            ))}
          </div>
        )}
      </Card>
      {error && <div className="mb-5"><ErrorState message={error} onRetry={() => load(meta.page)} /></div>}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading articles">
          {[1, 2, 3].map((item) => <div key={item} className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />)}
        </div>
      ) : articles.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{articles.map((article) => <ArticleCard key={article._id} article={article} />)}</div>
      ) : (
        <Card>
          <EmptyState
            title={hasFilters ? "No matching articles" : "No published articles yet"}
            description={hasFilters
              ? "Try another search or category."
              : canManageArticles
                ? "Create and publish a support guide to make it available here."
                : "This knowledge base is public. Support guides will appear here once the support team publishes them."}
            titleClassName="text-white"
            descriptionClassName="text-white"
            action={!hasFilters && canManageArticles ? (
              <Link
                to={managementPath}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-canvas transition hover:bg-brand-700"
              >
                Manage articles
              </Link>
            ) : undefined}
          />
        </Card>
      )}
      <div className="mt-5 flex items-center justify-between">
        <p className="text-xs text-white">{meta.total} {meta.total === 1 ? "article" : "articles"}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={loading || meta.page <= 1} onClick={() => load(meta.page - 1)}><ArrowLeft className="h-4 w-4" /> Previous</Button>
          <Button variant="secondary" disabled={loading || meta.page >= meta.pages} onClick={() => load(meta.page + 1)}>Next <ArrowRight className="h-4 w-4" /></Button>
        </div>
      </div>
    </>
  );
}

export function KnowledgeArticlePage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const notify = useToast();
  const [article, setArticle] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [voting, setVoting] = useState(false);
  const [voted, setVoted] = useState(false);
  const [feedback, setFeedback] = useState({ helpful: 0, notHelpful: 0 });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setVoted(false);
    api.get(`/knowledge/articles/${slug}`)
      .then(({ data }) => {
        if (!active) return;
        setArticle(data.data.article);
        setRelated(data.data.related);
        setFeedback(data.data.article.feedback);
      })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  const vote = async (helpful) => {
    if (!user) {
      notify("Sign in to rate this article", "error");
      return;
    }
    setVoting(true);
    try {
      const { data } = await api.post(`/knowledge/articles/${article._id}/feedback`, { helpful });
      setFeedback(data.data.counts);
      setVoted(true);
      notify("Thanks for helping improve this article");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setVoting(false);
    }
  };

  if (loading) return <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" role="status" aria-label="Loading article" />;
  if (error || !article) return <ErrorState message={error || "Knowledge article not found"} />;

  return (
    <>
      <Link to="/knowledge" className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-white hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> Knowledge base</Link>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0">
          <Card className="p-5 sm:p-8">
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-brand-700">{article.category}</span>
            <h1 className="mt-4 break-words text-3xl font-semibold tracking-tight text-white">{article.title}</h1>
            <p className="mt-3 text-base leading-7 text-white">{article.summary}</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 pb-5 text-xs text-white">
              <span>{article.author?.name ? `By ${article.author.name}` : "Support team"}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={article.publishedAt || article.updatedAt}>{formatDate(article.publishedAt || article.updatedAt)}</time>
            </div>
            <div className="prose prose-slate mt-6 max-w-none whitespace-pre-wrap break-words text-sm leading-7 text-white">{article.content}</div>
            {article.tags?.length > 0 && <div className="mt-7 flex flex-wrap gap-2">{article.tags.map((tag) => <span key={tag} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs text-white">{tag}</span>)}</div>}
          </Card>
          <Card className="mt-5 p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-semibold text-white">Was this article helpful?</h2>
                <p className="mt-1 text-xs text-white">{feedback.helpful} found this helpful · {feedback.notHelpful} did not</p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={voting || !user} onClick={() => vote(true)}><ThumbsUp className="h-4 w-4" /> Yes</Button>
                <Button variant="secondary" disabled={voting || !user} onClick={() => vote(false)}><ThumbsDown className="h-4 w-4" /> No</Button>
              </div>
            </div>
            {voted && <p className="mt-3 flex items-center gap-2 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Your feedback has been recorded.</p>}
            {!user && <p className="mt-2 text-xs text-white">Sign in to leave feedback.</p>}
          </Card>
        </article>
        <aside className="space-y-4">
          <Card className="p-5">
            <h2 className="font-semibold text-white">Related articles</h2>
            {related.length ? (
              <ul className="mt-3 divide-y divide-slate-100">
                {related.map((item) => <li key={item._id}><Link to={`/knowledge/articles/${item.slug}`} className="block py-3 text-sm font-medium text-brand-700 hover:text-brand-900">{item.title}<span className="mt-1 block text-xs font-normal text-white">{item.category}</span></Link></li>)}
              </ul>
            ) : <p className="mt-3 text-sm text-white">No related articles yet.</p>}
            <Link to="/knowledge" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">Browse all articles <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Card>
        </aside>
      </div>
    </>
  );
}

const emptyArticle = { title: "", summary: "", category: "", content: "", tags: "", status: "Draft" };

export function KnowledgeManagementPage() {
  const { user } = useAuth();
  const notify = useToast();
  const [articles, setArticles] = useState([]);
  const [form, setForm] = useState(emptyArticle);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isAdmin = user?.role === "ADMIN";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/knowledge/manage/articles");
      setArticles(data.data.articles);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const startEditing = async (id) => {
    try {
      const { data } = await api.get(`/knowledge/manage/articles/${id}`);
      const article = data.data.article;
      setEditingId(article._id);
      setForm({ ...article, tags: article.tags.join(", ") });
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    const payload = {
      title: form.title,
      summary: form.summary,
      category: form.category,
      content: form.content,
      status: form.status,
      tags: form.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
    };
    try {
      const response = editingId
        ? await api.patch(`/knowledge/articles/${editingId}`, payload)
        : await api.post("/knowledge/articles", payload);
      const saved = response.data.data.article;
      setEditingId(saved._id);
      setForm({ ...saved, tags: saved.tags.join(", ") });
      notify(saved.status === "Published" ? "Article published" : "Draft saved");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const newDraft = () => {
    setEditingId("");
    setForm(emptyArticle);
  };

  return (
    <>
      <PageHeader
        eyebrow={isAdmin ? "Administration" : "Support workspace"}
        title="Knowledge management"
        description={isAdmin ? "Create, review, and publish help articles for your users." : "Write and maintain support articles."}
        action={<Button onClick={newDraft}><Plus className="h-4 w-4" /> New article</Button>}
        titleClassName="text-white"
        descriptionClassName="text-white"
      />
      {error && <div className="mb-5"><ErrorState message={error} onRetry={load} /></div>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(18rem,0.7fr)_minmax(0,1.3fr)]">
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-white">Articles</h2>
            <span className="text-xs text-white">{articles.length}</span>
          </div>
          {loading ? <p className="py-8 text-center text-sm text-white">Loading articles…</p> : articles.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {articles.map((article) => (
                <li key={article._id}>
                  <button type="button" onClick={() => startEditing(article._id)} className={`w-full rounded-lg px-2 py-3 text-left hover:bg-slate-50 ${editingId === article._id ? "bg-blue-50" : ""}`}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-cloud">{article.title}</span>
                        <span className="mt-1 block text-xs text-white">{article.category} · {formatDate(article.updatedAt)}</span>
                      </span>
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${article.status === "Published" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{article.status}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No articles yet" description="Create a draft to start building your knowledge base." titleClassName="text-white" descriptionClassName="text-white" action={<Button variant="secondary" onClick={newDraft}>Create draft</Button>} />}
          <Link to="/knowledge" className="mt-4 inline-flex items-center gap-2 border-t border-slate-100 pt-4 text-xs font-semibold text-brand-700 hover:underline"><BookOpen className="h-4 w-4" /> View public knowledge base</Link>
        </Card>
        <Card className="p-5 sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{editingId ? "Editing article" : "New article"}</p>
              <h2 className="mt-1 text-lg font-semibold text-white">{form.title || "Untitled article"}</h2>
            </div>
            {editingId && form.status === "Published" && <Link to={`/knowledge/articles/${form.slug}`} className="text-xs font-semibold text-brand-700 hover:underline">View published</Link>}
          </div>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Title" name="title" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} minLength={4} maxLength={140} required />
            <Field as="textarea" label="Short summary" name="summary" value={form.summary} onChange={(event) => setForm((current) => ({ ...current, summary: event.target.value }))} minLength={10} maxLength={300} required />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category" name="category" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} maxLength={80} placeholder="e.g. Network" required />
              <Field label="Tags" name="tags" value={form.tags} onChange={(event) => setForm((current) => ({ ...current, tags: event.target.value }))} maxLength={400} placeholder="vpn, wifi, access" hint="Separate tags with commas." />
            </div>
            <Field as="textarea" label="Article content" name="content" value={form.content} onChange={(event) => setForm((current) => ({ ...current, content: event.target.value }))} minLength={20} maxLength={20000} className="[&_textarea]:min-h-72" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field as="select" label="Publication status" name="status" value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}>
                <option value="Draft">Draft</option>
                <option value="Published">Published</option>
              </Field>
              {editingId && <p className="flex items-end gap-2 pb-2 text-xs text-white"><Pencil className="h-4 w-4" /> Article changes are saved immediately.</p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <Button type="submit" loading={saving} disabled={saving}>{form.status === "Published" ? "Publish article" : "Save draft"}</Button>
            </div>
          </form>
        </Card>
      </div>
      <p className="sr-only" aria-live="polite">{loading ? "Loading knowledge articles" : `${articles.length} articles loaded`}</p>
    </>
  );
}
