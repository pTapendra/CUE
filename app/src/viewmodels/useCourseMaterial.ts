import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useApi } from '../api/ApiContext';
import type { Material } from '../api/types';

/**
 * A course's material, loaded each time the screen comes into view, to know which exams have some.
 * A failed load leaves it as it was: it only decides whether Quiz me shows.
 */
export function useCourseMaterial(courseId: string) {
  const api = useApi();
  const [materials, setMaterials] = useState<Material[]>([]);

  const reload = useCallback(async () => {
    try {
      setMaterials((await api.courseMaterial(courseId)).materials);
    } catch {
      // keep what was shown
    }
  }, [api, courseId]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { materials, reload };
}
