import type { Task } from "../shared/types";

export interface TreeItem {
   task: Task;
   child: boolean;
   orphan: boolean;
}

export function asTree(tasks: Task[]): TreeItem[] {
   const byId = new Map(tasks.map((task) => [task.id, task]));
   const hasPresentParent = (task: Task) => task.parentId !== null && byId.has(task.parentId);
   const parentOf = (task: Task): Task | undefined => {
      const parent = task.parentId ? byId.get(task.parentId) : undefined;
      return parent && parent.id !== task.id && !hasPresentParent(parent) ? parent : undefined;
   };

   const children = new Map<string, Task[]>();
   for (const task of tasks) {
      const parent = parentOf(task);
      if (parent) children.set(parent.id, [...(children.get(parent.id) ?? []), task]);
   }

   const seen = new Set<string>();
   const items: TreeItem[] = [];
   const emit = (task: Task, child: boolean) => {
      if (seen.has(task.id)) return;
      seen.add(task.id);
      items.push({ task, child, orphan: !child && Boolean(task.parentId) });
   };
   for (const task of tasks) {
      if (parentOf(task)) continue;
      emit(task, false);
      for (const kid of children.get(task.id) ?? []) emit(kid, true);
   }
   return items;
}
