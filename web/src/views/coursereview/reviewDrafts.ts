import type { RatingKey } from "./courseReviewText";

export type ReviewDraft = {
  teacherName: string;
  semester: string;
  title: string;
  content: string;
  anonymous: boolean;
  ratings: Record<RatingKey, number>;
};

type StoredDraft = { form: ReviewDraft; otherTeacher: boolean };

/** 只在本次打开期间保留，按账号和课程分开；键里带用户 id，换账号不会串。 */
const drafts = new Map<string, StoredDraft>();

export function saveReviewDraft(key: string, form: ReviewDraft, otherTeacher: boolean) {
  const touched = form.content.trim() || Object.values(form.ratings).some(Boolean);
  if (!touched) {
    drafts.delete(key);
    return;
  }
  drafts.set(key, { form: { ...form, ratings: { ...form.ratings } }, otherTeacher });
}

export function readReviewDraft(key: string) {
  return drafts.get(key) ?? null;
}

export function clearReviewDraft(key: string) {
  drafts.delete(key);
}
