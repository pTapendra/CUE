import { useState } from 'react';
import { useApi } from '../api/ApiContext';
import { friendlyMessage } from '../api/client';
import type { Material, SlidePick } from '../api/types';
import { pickSlides } from '../platform/pickSlides';
import { NOTE_MAX, TOO_LARGE, tooLarge, type ExamChoice } from './topics';

/** Which topic the material goes under: one of the course's topics, or a new one by name. */
export type TopicPick = { topicId: string } | { newName: string };

/**
 * The material sheet's form. Saving puts a no-course exam in the course first, then saves the material.
 * A refused save keeps everything the student typed and picked, with the message.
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
  const [slidesRemoved, setSlidesRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The text Cue read from the saved slides, once the student asks to see it. */
  const [readText, setReadText] = useState<string | null>(null);

  const keptSlides = material?.slideName && !slidesRemoved ? material.slideName : null;
  const slideName = picked?.name ?? keptSlides;
  const exam = exams.find((e) => e.id === examId) ?? null;
  const topicReady = 'topicId' in topic || topic.newName.trim().length > 0;
  const hasContent = note.trim().length > 0 || slideName !== null;
  const noteTooLong = note.trim().length > NOTE_MAX;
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
    setSlidesRemoved(false);
  }

  function removeSlides() {
    setPicked(null);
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
    canShowRead: keptSlides !== null && picked === null,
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
