/**
 * A hint attached to a form field without taking part in the layout.
 *
 * Written inline under the input, these made only the fields that had one taller, which a
 * grid row with `align-items: end` cannot line up. Absolute positioning keeps every cell the
 * same height.
 *
 * It opens downward, over the input. The panel it sits in clips its overflow, and the form
 * is the last thing in that panel — a popup above the trigger would be cut off.
 */
export function FieldHint({ label, children }: { label: string; children: string }) {
  return (
    <span
      className="field-hint"
      tabIndex={0}
      role="note"
      aria-label={`${label}: ${children}`}
    >
      ?<span className="field-hint-pop">{children}</span>
    </span>
  );
}
