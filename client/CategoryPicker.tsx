import { createContext, useContext } from "react";
import { categoryLabel, type CategoryFilter, UNCATEGORIZED } from "../shared/categories";
import { setCategoryFilter, useCategoryFilter } from "./categories";
import { HostMenu, type MenuEntry } from "./hostUi";

/**
 * True on a screen that put its picker in Paseo's header (`setHeaderActions`), so the picker in the body stays out.
 * COMPAT(pluginHeaderActions): FSH hosts from fullstackhouse/paseo#413 pass the screen `setHeaderActions`; the npm SDK
 * pin doesn't type it. Older hosts leave it undefined and keep the picker in the list's top row, as paseo-asks does.
 * Remove the fallback after 2027-06-01.
 */
export const PickerInHeader = createContext(false);

/**
 * Picks which sidebar project category the Inbox shows, with the sidebar switcher's choices. Absent while there are
 * no categories, and on hosts without the host menu or the category hooks.
 */
export function CategoryPicker(props: { inHeader?: boolean }) {
  const { categories, filter } = useCategoryFilter();
  const pickerInHeader = useContext(PickerInHeader);
  if (!HostMenu || categories.length === 0 || (pickerInHeader && !props.inHeader)) return null;
  const item = (id: string, value: CategoryFilter, label: string): MenuEntry => ({
    id,
    label,
    selected: value === filter,
    onSelect: () => setCategoryFilter(value),
  });
  const items: MenuEntry[] = [
    item("all", null, "All projects"),
    { id: "categories", separator: true },
    ...categories.map((category) => item(`category-${category.id}`, category.id, category.name)),
    item("uncategorized", UNCATEGORIZED, "Uncategorized"),
  ];
  const label = categoryLabel(filter, categories);
  return <HostMenu items={items} compactMode="sheet" trigger={{ icon: "Folder", label, accessibilityLabel: `Project category: ${label}` }} testID="inbox-category-filter" />;
}
