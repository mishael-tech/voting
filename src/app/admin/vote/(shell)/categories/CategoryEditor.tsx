"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConfirmButton, toast, useAction } from "@/components/client";
import { Icon } from "@/components/Icon";
import { SortableList } from "@/components/SortableList";
import { Avatar, Badge, Button, Card, cn, Field, Input, Select, Textarea } from "@/components/ui";
import {
  addCategoryAction,
  addNomineeAction,
  bulkAddNomineesAction,
  deleteCategoryAction,
  deleteNomineeAction,
  reorderCategoriesAction,
  reorderNomineesAction,
  setNomineePhotoAction,
  updateCategoryAction,
  updateNomineeAction,
} from "@/lib/admin/actions/category-actions";
import type { BallotCategory, BallotNominee } from "@/lib/election";
import { uploadImageFile } from "@/lib/image-client";

export function CategoryEditor({ categories, locked }: { categories: BallotCategory[]; locked: boolean }) {
  const router = useRouter();
  const { run } = useAction();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {!locked && <AddCategory onAdded={(id) => setOpenId(id)} />}
      {categories.length === 0 && (
        <p className="py-8 text-center text-muted">No categories yet. Add the first one above.</p>
      )}
      <SortableList
        items={categories}
        disabled={locked}
        className="space-y-3"
        onCommit={(ids) => run(() => reorderCategoriesAction(ids), { onOk: () => router.refresh() })}
        render={(cat, c) => (
          <Card className={cn("p-0 sm:p-0", c.dragging && "shadow-xl ring-2 ring-ring")}>
            <div className="flex items-center gap-1 p-2">
              {!locked && (
                <button {...c.handleProps} className="flex h-11 w-9 items-center justify-center text-muted">
                  <Icon name="grip" />
                </button>
              )}
              <button
                type="button"
                className="flex min-h-11 flex-1 items-center gap-2 rounded-lg px-2 text-left"
                aria-expanded={openId === cat.id}
                onClick={() => setOpenId(openId === cat.id ? null : cat.id)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{cat.title}</span>
                  <span className="text-xs text-muted">
                    {cat.nominees.length} nominee{cat.nominees.length === 1 ? "" : "s"}
                  </span>
                </span>
                {cat.nominees.length < 2 && <Badge tone="warning">Needs 2+</Badge>}
                <Icon name={openId === cat.id ? "up" : "down"} className="h-5 w-5 text-muted" />
              </button>
              {!locked && (
                <div className="flex">
                  <Button variant="ghost" size="sm" className="w-11 px-0" disabled={c.index === 0} onClick={c.moveUp} aria-label={`Move ${cat.title} up`}>
                    <Icon name="up" />
                  </Button>
                  <Button variant="ghost" size="sm" className="w-11 px-0" disabled={c.index === c.count - 1} onClick={c.moveDown} aria-label={`Move ${cat.title} down`}>
                    <Icon name="down" />
                  </Button>
                </div>
              )}
            </div>
            {openId === cat.id && <CategoryBody cat={cat} locked={locked} />}
          </Card>
        )}
      />
    </div>
  );
}

function AddCategory({ onAdded }: { onAdded: (id: string) => void }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  return (
    <Card>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addCategoryAction({ title, description }), {
            onOk: (r) => {
              setTitle("");
              setDescription("");
              if (r.ok && r.data) onAdded(r.data.id);
              router.refresh();
            },
          });
        }}
      >
        <h2 className="font-extrabold">Add a category</h2>
        <Field label="Title" htmlFor="new-cat-title">
          <Input id="new-cat-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Most Supportive" maxLength={80} required />
        </Field>
        <Field label="Description (optional)" htmlFor="new-cat-desc" hint="One short line shown under the title.">
          <Input id="new-cat-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={140} />
        </Field>
        <Button type="submit" disabled={pending || !title.trim()}>
          <Icon name="plus" /> Add category
        </Button>
      </form>
    </Card>
  );
}

function CategoryBody({ cat, locked }: { cat: BallotCategory; locked: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [title, setTitle] = useState(cat.title);
  const [description, setDescription] = useState(cat.description ?? "");
  const [awardGroup, setAwardGroup] = useState(cat.awardGroup ?? "");
  const [division, setDivision] = useState<"" | "male" | "female">(cat.division ?? "");
  const dirty =
    title !== cat.title ||
    description !== (cat.description ?? "") ||
    awardGroup !== (cat.awardGroup ?? "") ||
    division !== (cat.division ?? "");

  return (
    <div className="space-y-5 border-t border-line p-4">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateCategoryAction(cat.id, { title, description, awardGroup, division: division || null }), {
            success: "Saved.",
            onOk: () => router.refresh(),
          });
        }}
      >
        <Field label="Title" htmlFor={`t-${cat.id}`}>
          <Input id={`t-${cat.id}`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
        </Field>
        <Field label="Description" htmlFor={`d-${cat.id}`}>
          <Input id={`d-${cat.id}`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={140} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Award name (optional)" htmlFor={`a-${cat.id}`} hint="Shown as the ballot heading, e.g. Most Influential.">
            <Input id={`a-${cat.id}`} value={awardGroup} onChange={(e) => setAwardGroup(e.target.value)} maxLength={80} />
          </Field>
          <Field label="Division" htmlFor={`v-${cat.id}`}>
            <Select id={`v-${cat.id}`} value={division} onChange={(e) => setDivision(e.target.value as "" | "male" | "female")}>
              <option value="">None</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </Select>
          </Field>
        </div>
        {dirty && (
          <Button type="submit" size="sm" disabled={pending}>
            Save changes
          </Button>
        )}
      </form>

      <section aria-label={`Nominees in ${cat.title}`} className="space-y-2">
        <h3 className="text-sm font-extrabold tracking-wide text-muted uppercase">Nominees</h3>
        <SortableList
          items={cat.nominees}
          disabled={locked}
          className="divide-y divide-line rounded-xl border border-line"
          onCommit={(ids) => run(() => reorderNomineesAction(cat.id, ids), { onOk: () => router.refresh() })}
          render={(n, c) => (
            <NomineeRow nominee={n} locked={locked} handle={!locked ? <button {...c.handleProps} className="flex h-11 w-8 items-center justify-center text-muted"><Icon name="grip" /></button> : null} />
          )}
        />
        {!locked && <AddNominees categoryId={cat.id} />}
      </section>

      {!locked && (
        <div className="border-t border-line pt-4">
          <ConfirmButton
            variant="ghost"
            className="text-danger"
            title={`Delete "${cat.title}"?`}
            body="This deletes the category and all its nominees. It can't be undone."
            confirmLabel="Delete category"
            onConfirm={() => run(() => deleteCategoryAction(cat.id), { success: "Category deleted.", onOk: () => router.refresh() })}
          >
            <Icon name="trash" /> Delete category
          </ConfirmButton>
        </div>
      )}
    </div>
  );
}

function NomineeRow({ nominee, locked, handle }: { nominee: BallotNominee; locked: boolean; handle: React.ReactNode }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(nominee.name);
  const [subtitle, setSubtitle] = useState(nominee.subtitle ?? "");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(file, "photo");
      await run(() => setNomineePhotoAction(nominee.id, url), { success: "Photo updated.", onOk: () => router.refresh() });
    } catch (e) {
      toast((e as Error).message, "danger");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="flex items-start gap-2 p-2">
      {handle}
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl"
        aria-label={nominee.photoUrl ? `Change photo for ${nominee.name}` : `Add photo for ${nominee.name}`}
        disabled={uploading}
      >
        <Avatar name={nominee.name} url={nominee.photoUrl} className="h-12 w-12 text-sm" />
        <span className="absolute inset-x-0 bottom-0 flex justify-center bg-black/55 py-0.5 text-white">
          {uploading ? <span className="text-[10px]">…</span> : <Icon name="camera" className="h-3.5 w-3.5" />}
        </span>
      </button>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      {editing ? (
        <form
          className="flex-1 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => updateNomineeAction(nominee.id, { name, subtitle }), {
              success: "Saved.",
              onOk: () => {
                setEditing(false);
                router.refresh();
              },
            });
          }}
        >
          <Input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
          <Input aria-label="Subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Optional tag line" maxLength={80} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              Save
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="min-w-0 flex-1 py-1">
            <p className="truncate font-semibold">{nominee.name}</p>
            {nominee.subtitle && <p className="truncate text-xs text-muted">{nominee.subtitle}</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`Edit ${nominee.name}`}>
            Edit
          </Button>
          {nominee.photoUrl && (
            <ConfirmButton
              variant="ghost"
              size="sm"
              className="w-11 px-0"
              ariaLabel={`Remove photo for ${nominee.name}`}
              title="Remove photo?"
              confirmLabel="Remove"
              onConfirm={() => run(() => setNomineePhotoAction(nominee.id, null), { onOk: () => router.refresh() })}
            >
              <Icon name="x" />
            </ConfirmButton>
          )}
          {!locked && (
            <ConfirmButton
              variant="ghost"
              size="sm"
              className="w-11 px-0 text-danger"
              ariaLabel={`Delete ${nominee.name}`}
              title={`Delete ${nominee.name}?`}
              confirmLabel="Delete"
              onConfirm={() => run(() => deleteNomineeAction(nominee.id), { onOk: () => router.refresh() })}
            >
              <Icon name="trash" />
            </ConfirmButton>
          )}
        </>
      )}
    </div>
  );
}

function AddNominees({ categoryId }: { categoryId: string }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [bulk, setBulk] = useState(false);
  const [name, setName] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [text, setText] = useState("");

  if (bulk) {
    return (
      <form
        className="space-y-2 rounded-xl bg-surface-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => bulkAddNomineesAction(categoryId, text), {
            onOk: (r) => {
              toast(`Added ${r.ok && r.data ? r.data.added : 0} nominees.`, "success");
              setText("");
              setBulk(false);
              router.refresh();
            },
          });
        }}
      >
        <Field label="Paste names, one per line" htmlFor={`bulk-${categoryId}`}>
          <Textarea id={`bulk-${categoryId}`} rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Ada\nBayo\nChidi"} />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={pending || !text.trim()}>
            Add all
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setBulk(false)}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="space-y-2 rounded-xl bg-surface-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addNomineeAction(categoryId, { name, subtitle }), {
          onOk: () => {
            setName("");
            setSubtitle("");
            router.refresh();
          },
        });
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="Nominee name" placeholder="Nominee name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        <Input aria-label="Subtitle (optional)" placeholder="Subtitle (optional)" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={80} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending || !name.trim()}>
          <Icon name="plus" /> Add nominee
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setBulk(true)}>
          Bulk add
        </Button>
      </div>
    </form>
  );
}
