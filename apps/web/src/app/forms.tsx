"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { CATEGORIES, type CompImport, CONDITIONS, type Listing } from "@/lib/api";
import { CATEGORY_TEXT, CONDITION_TEXT } from "@/lib/format";
import { box, button, input, quiet } from "@/lib/styles";
import { createListing, type FormState, importComps, publishListing, readAgain, saveListing } from "./actions";

const wide = `${input} w-full`;
const Field = ({ name, children, hint }: { name: string; children: ReactNode; hint?: string }) => (
  <label className="flex min-w-0 flex-col gap-1 text-sm">
    {name}
    {children}
    {hint ? <span className="text-xs text-zinc-500">{hint}</span> : null}
  </label>
);
const Status = ({ state }: { state: FormState }) =>
  state.error ? (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {state.error}
    </p>
  ) : state.done ? (
    <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
      {state.done}
    </p>
  ) : null;

/** Reloads the server-rendered page on an interval while something is still changing. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function NewListingForm() {
  const [state, action, pending] = useActionState(createListing, { error: null });
  return (
    <form action={action} className={box}>
      <Field name="Your notes" hint="Paste what you would tell a buyer: make, model, year, hours, condition, what is new or needs work.">
        <textarea
          name="specText"
          required
          minLength={10}
          rows={7}
          className={wide}
          placeholder="e.g. JCB 3DX Super 2019 model, 6,450 hrs, Pune. New rear tyres, AC cabin. Small leak at boom cylinder."
        />
      </Field>
      <Field name="Photos" hint="Up to 6 JPEG, PNG or WebP photos, 5 MB each. With an Anthropic key, Claude reads them too.">
        <input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple className="text-sm" />
      </Field>
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>
          {pending ? "Uploading…" : "Read and price it"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function ReadAgain({ id }: { id: number }) {
  const [state, action, pending] = useActionState(readAgain, { error: null });
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button className={quiet} disabled={pending}>
        Read again
      </button>
      <Status state={state} />
    </form>
  );
}

export function EditForm({ listing: l }: { listing: Listing }) {
  const [state, action, pending] = useActionState(saveListing, { error: null });
  return (
    <form action={action} className={box}>
      <h2 className="font-medium">Listing</h2>
      <input type="hidden" name="id" value={l.id} />
      <Field name="Title">
        <input name="title" required maxLength={120} defaultValue={l.title ?? ""} className={wide} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field name="Type">
          <select name="category" defaultValue={l.category ?? ""} className={wide}>
            <option value="">Not known</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_TEXT[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field name="Make">
          <input name="make" maxLength={60} defaultValue={l.make ?? ""} className={wide} />
        </Field>
        <Field name="Model">
          <input name="model" maxLength={60} defaultValue={l.model ?? ""} className={wide} />
        </Field>
        <Field name="Year">
          <input name="year" type="number" min={1950} max={2100} defaultValue={l.year ?? ""} className={wide} />
        </Field>
        <Field name="Hours">
          <input name="hours" type="number" min={0} defaultValue={l.hours ?? ""} className={wide} />
        </Field>
        <Field name="Condition">
          <select name="condition" defaultValue={l.condition ?? ""} className={wide}>
            <option value="">Not known</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {CONDITION_TEXT[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field name="City">
          <input name="city" maxLength={60} defaultValue={l.city ?? ""} className={wide} />
        </Field>
      </div>
      <Field name="Description">
        <textarea name="description" required maxLength={2000} rows={3} defaultValue={l.description ?? ""} className={wide} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="Good points" hint="One per line">
          <textarea name="features" rows={3} defaultValue={l.features.join("\n")} className={wide} />
        </Field>
        <Field name="Known issues" hint="One per line: buyers trust a listing that says them">
          <textarea name="issues" rows={3} defaultValue={l.issues.join("\n")} className={wide} />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function PublishForm({ id, suggested }: { id: number; suggested: string }) {
  const [state, action, pending] = useActionState(publishListing, { error: null });
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={id} />
      <Field name="Asking price (₹)" hint="Such as 18,50,000 or 18.5 lakh">
        <input name="price" required defaultValue={suggested} className={input} />
      </Field>
      <button className={button} disabled={pending}>
        {pending ? "Publishing…" : "Publish"}
      </button>
      <Status state={state} />
    </form>
  );
}

export function CompImportForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompImport | null>(null);
  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const r = await importComps(await file.text());
      if (r.ok) setResult(r.result);
      else setError(r.error);
    } catch {
      setError("The import failed; try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={box}>
      <h2 className="font-medium">Import sales</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        A CSV of machines you sold, or prices you trust: type, make, model, year and price, with hours, city, sale date and a stock number
        when you have them. Importing the same sheet again adds nothing.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="Sales sheet (CSV)"
        disabled={busy}
        className="text-sm"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
          e.target.value = "";
        }}
      />
      {busy ? <p className="text-sm">Importing…</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {result ? (
        <div role="status" className="text-sm">
          <p className="text-emerald-700 dark:text-emerald-400">
            Added {result.added.toLocaleString("en-IN")} sales
            {result.duplicates ? `, ${result.duplicates.toLocaleString("en-IN")} already imported` : ""}
            {result.skipped ? `, ${result.skipped.toLocaleString("en-IN")} skipped` : ""}.
          </p>
          {result.problems.length ? (
            <ul className="mt-1 list-disc pl-5 text-zinc-600 dark:text-zinc-400">
              {result.problems.slice(0, 5).map((p) => (
                <li key={p.row}>
                  Row {p.row}: {p.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
