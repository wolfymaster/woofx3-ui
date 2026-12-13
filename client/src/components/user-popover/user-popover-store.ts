import { atom } from "nanostores";
import type { EventSubject } from "@/lib/event-subject";

/** The viewer whose popover is open; null when none is. */
export const $popoverSubject = atom<EventSubject | null>(null);

export function openUserPopover(subject: EventSubject): void {
  $popoverSubject.set(subject);
}

export function closeUserPopover(): void {
  $popoverSubject.set(null);
}
