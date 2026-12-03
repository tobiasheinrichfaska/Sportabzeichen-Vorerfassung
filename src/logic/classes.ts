// Behinderungsklassen of an athlete and the class tree that supports the Einstufung.
import type { Athlete, Catalog, ClassId, DisabilityClass } from './types.ts';

/** Classes the evaluation uses: every matching class the examiner has not deactivated. */
export function activeClassIds(athlete: Pick<Athlete, 'classIds' | 'inactiveClassIds'>): ClassId[] {
  return athlete.classIds.filter((id) => !athlete.inactiveClassIds.includes(id));
}

/** `none`: not among the athlete's possible classes; `inactive`: possible, but the examiner does not use it. */
export type ClassStatus = 'none' | 'active' | 'inactive';

export function classStatus(
  athlete: Pick<Athlete, 'classIds' | 'inactiveClassIds'>,
  id: ClassId,
): ClassStatus {
  if (!athlete.classIds.includes(id)) return 'none';
  return athlete.inactiveClassIds.includes(id) ? 'inactive' : 'active';
}

/** „B 2 – nicht gewertet“ for a deactivated class, else just the id. */
export function classStatusText(id: ClassId, status: ClassStatus): string {
  return status === 'inactive' ? `${id} – nicht gewertet` : id;
}

/** The athlete with the class used / not used; a class that is not possible changes nothing (same object). */
export function withClassToggled<T extends Pick<Athlete, 'classIds' | 'inactiveClassIds'>>(
  athlete: T,
  id: ClassId,
): T {
  const status = classStatus(athlete, id);
  if (status === 'none') return athlete;
  return {
    ...athlete,
    inactiveClassIds:
      status === 'inactive'
        ? athlete.inactiveClassIds.filter((entry) => entry !== id)
        : [...athlete.inactiveClassIds, id],
  };
}

/** Short hint for the pages that offer exercises: which classes the examiner does not use; null if none. */
export function inactiveClassNote(
  athlete: Pick<Athlete, 'classIds' | 'inactiveClassIds'>,
): string | null {
  const inactive = athlete.classIds.filter((id) => athlete.inactiveClassIds.includes(id));
  return inactive.length === 0 ? null : `nicht gewertet: ${inactive.join(', ')}`;
}

export interface ClassBranch {
  main: DisabilityClass;
  subgroups: DisabilityClass[];
}

/** Main classes in catalog order, each with its subgroups — the structure to choose from. */
export function classTree(catalog: Pick<Catalog, 'classes'>): ClassBranch[] {
  return catalog.classes
    .filter((entry) => entry.parentId === undefined)
    .map((main) => ({
      main,
      subgroups: catalog.classes.filter((entry) => entry.parentId === main.id),
    }));
}
