import { useState } from "react";
import { ShieldCheck, UserRound } from "lucide-react";
import { Button, Card, Field, PageHeader } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getErrorMessage } from "../services/api";
import { updateUserProfile } from "../services/authService";

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const notify = useToast();
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    try {
      const updatedUser = await updateUserProfile(form);
      setUser(updatedUser);
      notify("Profile updated");
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Account" title="My profile" description="Keep your contact details up to date." />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(16rem,0.7fr)]">
        <Card className="p-5 sm:p-7">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-700"><UserRound className="h-5 w-5" /></div>
            <div><h2 className="font-semibold text-navy-950">Personal information</h2><p className="mt-1 text-xs text-slate-500">Changes apply to your FixTrack profile.</p></div>
          </div>
          <form onSubmit={submit} className="space-y-5">
            <Field label="Full name" name="name" defaultValue={user.name} minLength={2} maxLength={80} required />
            <Field label="Email address" name="email" type="email" defaultValue={user.email} required />
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" loading={saving} disabled={saving}>{saving ? "Saving..." : "Save changes"}</Button>
            </div>
          </form>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><ShieldCheck className="h-5 w-5" /></div>
            <div><h2 className="font-semibold text-navy-950">Account access</h2><p className="text-xs text-slate-500">Role and account security</p></div>
          </div>
          <div className="mt-5 rounded-lg bg-slate-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Current role</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">{user.role === "ADMIN" ? "Administrator" : "Member"}</p>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">Passwords are securely hashed and are never shown in your profile.</p>
        </Card>
      </div>
    </>
  );
}
