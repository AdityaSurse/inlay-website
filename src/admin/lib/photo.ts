import aditya from "@/assets/aditya.jpg";
import shravan from "@/assets/shravan.jpg";
import amey from "@/assets/amey.jpg";
import aarav from "@/assets/aarav.jpg";

const PHOTO_MAP: Record<string, string> = {
  aditya,
  shravan,
  amey,
  aarav,
};

export function getTeamPhoto(photoKey: string | null | undefined): string | undefined {
  if (!photoKey) return undefined;
  return PHOTO_MAP[photoKey.toLowerCase()];
}
