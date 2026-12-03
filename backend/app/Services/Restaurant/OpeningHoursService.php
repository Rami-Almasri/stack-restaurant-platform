<?php

namespace App\Services\Restaurant;

use App\Models\Restaurant;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/** Opening-hours logic in the restaurant's own timezone (never the server's). */
class OpeningHoursService
{
    public function localNow(Restaurant $restaurant): CarbonImmutable
    {
        return CarbonImmutable::now($restaurant->timezone);
    }

    public function isOpenAt(Restaurant $restaurant, CarbonInterface $moment): bool
    {
        $local = CarbonImmutable::instance($moment)->setTimezone($restaurant->timezone);

        // A window that started yesterday and runs past midnight still counts.
        return $this->windowContains($restaurant, $local, $local) || $this->windowContains($restaurant, $local->subDay(), $local);
    }

    public function isOpenNow(Restaurant $restaurant): bool
    {
        return $this->isOpenAt($restaurant, $this->localNow($restaurant));
    }

    /** @return array{opens_at:?string, closes_at:?string, is_closed:bool, note:?string} */
    public function hoursFor(Restaurant $restaurant, CarbonInterface $localDate): array
    {
        $special = $restaurant->specialHours->first(fn ($s) => $s->date->format('Y-m-d') === $localDate->format('Y-m-d'));
        if ($special) {
            return ['opens_at' => $special->opens_at, 'closes_at' => $special->closes_at, 'is_closed' => $special->is_closed, 'note' => $special->note];
        }
        $regular = $restaurant->openingHours->firstWhere('day_of_week', $localDate->dayOfWeek);

        return [
            'opens_at' => $regular?->opens_at,
            'closes_at' => $regular?->closes_at,
            'is_closed' => ! $regular || $regular->is_closed || ! $regular->opens_at,
            'note' => null,
        ];
    }

    /** Next moment the restaurant opens (within 7 days), in local time. */
    public function nextOpening(Restaurant $restaurant): ?CarbonImmutable
    {
        $now = $this->localNow($restaurant);
        for ($d = 0; $d < 8; $d++) {
            $day = $now->addDays($d)->startOfDay();
            $h = $this->hoursFor($restaurant, $day);
            if ($h['is_closed']) {
                continue;
            }
            $opens = $day->setTimeFromTimeString($h['opens_at']);
            if ($opens->greaterThan($now)) {
                return $opens;
            }
        }

        return null;
    }

    private function windowContains(Restaurant $restaurant, CarbonImmutable $day, CarbonImmutable $moment): bool
    {
        $h = $this->hoursFor($restaurant, $day);
        if ($h['is_closed']) {
            return false;
        }
        $opens = $day->startOfDay()->setTimeFromTimeString($h['opens_at']);
        $closes = $day->startOfDay()->setTimeFromTimeString($h['closes_at']);
        if ($closes->lessThanOrEqualTo($opens)) {
            $closes = $closes->addDay();
        }

        return $moment->greaterThanOrEqualTo($opens) && $moment->lessThan($closes);
    }
}
