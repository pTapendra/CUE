import { useState } from 'react';
import { useApi } from '../api/ApiContext';
import { friendlyMessage } from '../api/client';
import type { CanvasFile, Material, SlidePick } from '../api/types';
import { pickSlides } from '../platform/pickSlides';
import { addingLabel, importProblems, MAX_IMPORT } from './canvasImport';
import { NOTE_MAX, TOO_LARGE, tooLarge, type ExamChoice } from './topics';

/** Which topic the material goes under: one of the course's topics, or a new one by name. */
export type TopicPick = { topicId: string } | { newName: string };

/**
 * The material sheet's form. Saving puts a no-course exam in the course first, then saves the material.
 * A refused save keeps everything the student typed and picked, with the message.
 *
 * Slides come from the phone or from Canvas. One file from Canvas saves like an upload, with the note;
 * several (only when adding) each become their own material, without a note.
 */
export function useMaterialForm({
  courseId,
  material,
  topicId,
  examId: presetExamId = null,
  exams,
  onSaved,
}: {
  courseId: string;
  /** The material being edited; null when adding. */
  material: Material | null;
  /** The topic preset when adding from a topic. */
  topicId: string | null;
  /** The exam preset when adding from an exam. */
  examId?: string | null;
  exams: ExamChoice[];
  onSaved: (warning: string | null) => void;
}) {
  const api = useApi();
  const [topic, setTopic] = useState<TopicPick>(
    material ? { topicId: material.topicId } : topicId ? { topicId } : { newName: '' },
  );
  const [note, setNote] = useState(material?.note ?? '');
  const [examId, setExamId] = useState<string | null>(material ? material.examId : presetExamId);
  /** A newly picked file; null when none was picked. */
  const [picked, setPicked] = useState<SlidePick | null>(null);
  /** Files picked from Canvas instead; null when none were. */
  const [fromCanvas, setFromCanvas] = useState<CanvasFile[] | null>(null);
  const [slidesRemoved, setSlidesRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The text Cue read from the saved slides, once the student asks to see it. */
  const [readText, setReadText] = useState<string | null>(null);

  const keptSlides = material?.slideName && !slidesRemoved ? material.slideName : null;
  const several = fromCanvas !== null && fromCanvas.length > 1;
  const slideName = picked?.name ?? (fromCanvas?.length === 1 ? fromCanvas[0]!.name : null) ?? (fromCanvas ? null : keptSlides);
  const exam = exams.find((e) => e.id === examId) ?? null;
  const topicReady = 'topicId' in topic || topic.newName.trim().length > 0;
  const hasContent = several || note.trim().length > 0 || slideName !== null;
  const noteTooLong = !several && note.trim().length > NOTE_MAX;
  const canSave = topicReady && hasContent && !noteTooLong && !busy;

  async function choose() {
    setError(null);
    const pick = await pickSlides();
    if (!pick) return;
    if (tooLarge(pick)) {
      setError(TOO_LARGE);
      return;
    }
    setPicked(pick);
    setFromCanvas(null);
    setSlidesRemoved(false);
  }

  function pickFromCanvas(files: CanvasFile[]) {
    setError(null);
    setFromCanvas(files.length > 0 ? files : null);
    setPicked(null);
    setSlidesRemoved(false);
  }

  function removeSlides() {
    setPicked(null);
    setFromCanvas(null);
    setSlidesRemoved(true);
  }

  async function showRead() {
    if (!material) return;
    setError(null);
    try {
      setReadText((await api.getMaterial(material.id)).slideText ?? '');
    } catch (err) {
      setError(friendlyMessage(err));
    }
  }

  async function save(): Promise<boolean> {
    if (!canSave) return false;
    setBusy(true);
    setError(null);
    try {
      if (exam?.noCourse) await api.updateItem(exam.id, { courseId });
      let target: { topicId: string } | { courseId: string; topicName: string } =
        'topicId' in topic ? topic : { courseId, topicName: topic.newName.trim() };
      // Moving existing material to a new topic: the topic is made first, as an edit can only name a topic.
      if (material && 'topicName' in target) target = { topicId: (await api.addTopic(courseId, target.topicName)).id };
      if (fromCanvas && !material) return await importFiles(target, fromCanvas);
      if (fromCanvas && material) {
        const saved = await api.saveMaterial(material.id, { topic: target, note, examId, canvasFileId: fromCanvas[0]!.id });
        onSaved(saved.warning);
        return true;
      }
      const slides = picked ?? (slidesRemoved && material?.slideName ? null : undefined);
      const saved = await api.saveMaterial(material?.id ?? null, { topic: target, note, examId, ...(slides !== undefined ? { slides } : {}) });
      onSaved(saved.warning);
      return true;
    } catch (err) {
      setError(friendlyMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Imports the files; when some couldn't be added, says which and why, and keeps the sheet open. */
  async function importFiles(target: { topicId: string } | { courseId: string; topicName: string }, files: CanvasFile[]): Promise<boolean> {
    const { results } = await api.importMaterial({
      topic: target,
      examId,
      note: files.length === 1 && note.trim() ? note : null,
      canvasFileIds: files.map((f) => f.id),
    });
    const added = results.filter((r) => r.material);
    if (added.length === results.length) {
      onSaved(added.find((r) => r.warning)?.warning ?? null);
      return true;
    }
    if (added.length > 0) onSaved(null);
    setError(importProblems(results, new Map(files.map((f) => [f.id, f.name]))));
    setFromCanvas(null);
    return false;
  }

  return {
    topic,
    setTopic,
    note,
    setNote,
    examId,
    setExamId,
    exam,
    slideName,
    pickedNew: picked !== null,
    /** The saved slides can be shown ("What Cue read"): there are some, and they aren't being replaced or removed. */
    canShowRead: keptSlides !== null && picked === null && fromCanvas === null,
    fromCanvas,
    several,
    pickFromCanvas,
    /** How many Canvas files can be picked: one when editing. */
    importMax: material ? 1 : MAX_IMPORT,
    /** The topic chosen, for marking the Canvas files it already has. */
    chosenTopicId: 'topicId' in topic ? topic.topicId : null,
    busyLabel: busy && several ? addingLabel(fromCanvas!.length) : null,
    readText,
    showRead,
    choose,
    removeSlides,
    noteTooLong,
    canSave,
    busy,
    error,
    save,
  };
}
