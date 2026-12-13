import { useEffect, useState } from "react";
import { BookOpen, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import api, { getErrorMessage } from "../services/api";

export default function KnowledgeSuggestions({ category, search = "" }) {
  const [articles, setArticles] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!category && search.trim().length < 3) {
      setArticles([]);
      setError("");
      return undefined;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get("/knowledge/suggestions", {
          params: { category, search: search.trim().length >= 3 ? search.trim() : undefined },
        });
        if (active) {
          setArticles(data.data.articles || []);
          setError("");
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [category, search]);

  if (!category && search.trim().length < 3) return null;
  return (
    <section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4" aria-label="Suggested knowledge articles">
      <div className="flex items-center gap-2 text-sm font-semibold text-navy-950">
        <BookOpen className="h-4 w-4 text-brand-600" />
        Helpful articles
      </div>
      {error ? (
        <p className="mt-2 text-xs text-red-700">{error}</p>
      ) : articles.length ? (
        <ul className="mt-2 divide-y divide-blue-100">
          {articles.map((article) => (
            <li key={article._id}>
              <Link to={`/knowledge/articles/${article.slug}`} className="flex items-center justify-between gap-3 py-2 text-sm text-brand-800 hover:text-brand-950">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{article.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-slate-600">{article.summary}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-slate-500">No matching published articles yet.</p>
      )}
    </section>
  );
}
