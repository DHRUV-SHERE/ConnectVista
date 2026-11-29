import {
  Wrench, Plug, Hammer, Paintbrush, WashingMachine, Sparkles, Building, BadgeCheck,
  BookOpen, Scissors, Code, CalendarDays, Droplets,
} from "lucide-react";

const RULES = [
  [/plumb|water|pipe/i, Droplets],
  [/electric|wiring/i, Plug],
  [/carpent|wood|furnit/i, Hammer],
  [/paint|polish/i, Paintbrush],
  [/appliance|ac\b|fridge|repair/i, WashingMachine],
  [/clean|sanit|pest/i, Sparkles],
  [/civil|construct|mason|tile/i, Building],
  [/tutor|teach|learn/i, BookOpen],
  [/beauty|salon|spa|hair/i, Scissors],
  [/web|software|it\b|tech/i, Code],
  [/event|wedding|party/i, CalendarDays],
  [/special/i, BadgeCheck],
];

/** Pick a lucide icon component for a service category name or id. */
export function iconForCategory(label = "") {
  for (const [re, Icon] of RULES) if (re.test(label)) return Icon;
  return Wrench;
}
