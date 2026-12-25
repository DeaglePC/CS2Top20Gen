import { TeamAchievement } from "@/types/player";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Plus, X } from "lucide-react";
import { useI18n } from "@/i18n";
import { hasMajorKeyword } from "@/components/PlayerCard/MajorMark";

interface AchievementsFormProps {
  achievements: TeamAchievement[];
  onChange: (achievements: TeamAchievement[]) => void;
}

export function AchievementsForm({
  achievements,
  onChange,
}: AchievementsFormProps) {
  const { t } = useI18n();
  const places: Array<"1ST" | "2ND" | "3RD"> = ["1ST", "2ND", "3RD"];

  const getAchievementByPlace = (place: "1ST" | "2ND" | "3RD") => {
    return achievements.find((a) => a.place === place) || { place, events: [] as string[], majorEvents: [] as (boolean | undefined)[] };
  };

  // Major 标记与 events 按下标对齐：保留手动 true/false，未标记的槽位保持 undefined（按赛事名自动识别）
  const majorFlagsOf = (achievement: { events: string[]; majorEvents?: (boolean | null | undefined)[] }) =>
    achievement.events.map((_, i) => achievement.majorEvents?.[i] ?? undefined);

  const updateAchievement = (
    place: "1ST" | "2ND" | "3RD",
    events: string[],
    majorEvents: (boolean | undefined)[]
  ) => {
    const existing = achievements.filter((a) => a.place !== place);
    if (events.length > 0) {
      onChange([...existing, { place, events, majorEvents }]);
    } else {
      onChange(existing);
    }
  };

  const addEvent = (place: "1ST" | "2ND" | "3RD") => {
    const current = getAchievementByPlace(place);
    updateAchievement(
      place,
      [...current.events, ""],
      [...majorFlagsOf(current), undefined]
    );
  };

  const removeEvent = (place: "1ST" | "2ND" | "3RD", index: number) => {
    const current = getAchievementByPlace(place);
    const flags = majorFlagsOf(current);
    updateAchievement(
      place,
      current.events.filter((_, i) => i !== index),
      flags.filter((_, i) => i !== index)
    );
  };

  const updateEvent = (
    place: "1ST" | "2ND" | "3RD",
    index: number,
    value: string
  ) => {
    const current = getAchievementByPlace(place);
    const updated = [...current.events];
    updated[index] = value;
    updateAchievement(place, updated, majorFlagsOf(current));
  };

  const toggleMajor = (place: "1ST" | "2ND" | "3RD", index: number) => {
    const current = getAchievementByPlace(place);
    const flags = majorFlagsOf(current);
    const effective = flags[index] ?? hasMajorKeyword(current.events[index] ?? "");
    flags[index] = !effective;
    updateAchievement(place, current.events, flags);
  };

  const placeLabels: Record<"1ST" | "2ND" | "3RD", { labelKey: string; noAchievementKey: string; color: string }> = {
    "1ST": { labelKey: "form.place1st", noAchievementKey: "form.noAchievement1st", color: "text-yellow-400" },
    "2ND": { labelKey: "form.place2nd", noAchievementKey: "form.noAchievement2nd", color: "text-gray-300" },
    "3RD": { labelKey: "form.place3rd", noAchievementKey: "form.noAchievement3rd", color: "text-amber-600" },
  };

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-gold">{t("form.achievements")}</h3>

      {places.map((place) => {
        const achievement = getAchievementByPlace(place);
        const { labelKey, noAchievementKey, color } = placeLabels[place];

        return (
          <div key={place} className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className={color}>{t(labelKey)}</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => addEvent(place)}
                className={`${color} hover:opacity-80`}
              >
                <Plus className="w-4 h-4 mr-1" />
                {t("form.addEvent")}
              </Button>
            </div>
            {achievement.events.map((event, index) => {
              const majorActive = achievement.majorEvents?.[index] ?? hasMajorKeyword(event);
              return (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={event}
                    onChange={(e) => updateEvent(place, index, e.target.value)}
                    placeholder={t("form.eventNamePlaceholder")}
                    className="flex-1"
                  />
                  <button
                    type="button"
                    aria-pressed={majorActive}
                    title={t("form.majorTip")}
                    onClick={() => toggleMajor(place, index)}
                    className={`h-8 shrink-0 rounded-md border px-2 text-[10px] font-bold tracking-wider transition-colors ${
                      majorActive
                        ? "border-yellow-500 bg-yellow-500/15 text-yellow-400"
                        : "border-zinc-700 text-zinc-500 hover:border-yellow-500/50 hover:text-yellow-400"
                    }`}
                  >
                    {t("form.major")}
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeEvent(place, index)}
                    className="text-red-500 hover:text-red-400"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              );
            })}
            {achievement.events.length === 0 && (
              <p className="text-sm text-gray-500">{t(noAchievementKey)}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
