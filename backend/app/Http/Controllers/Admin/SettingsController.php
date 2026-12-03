<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\DeliveryZone;
use App\Models\DiningTable;
use App\Services\Builder\CatalogCache;
use App\Services\Support\AuditLogger;
use App\Services\Support\ImageService;
use App\Support\Media;
use App\Support\Validation\Rules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Restaurant settings: profile, ordering, tax, branding, hours, special days, zones, QR tables. */
class SettingsController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function show(): JsonResponse
    {
        $r = $this->restaurant()->load(['openingHours', 'specialHours', 'deliveryZones', 'tables']);

        return $this->ok($r->toArray() + [
            'logo' => Media::image($r->logo_path),
            'timezones' => \DateTimeZone::listIdentifiers(),
            'frontend_url' => config('stack.frontend_url'),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate(array_merge(
            Rules::translatable('tagline', false, 160),
            Rules::translatable('description', false, 2000),
            Rules::imagePath('logo_path'),
            [
                'name' => ['sometimes', 'string', 'max:80'],
                'currency' => ['sometimes', 'string', 'size:3', 'regex:/^[A-Z]{3}$/'],
                'default_locale' => ['sometimes', 'in:en,ar'],
                'timezone' => ['sometimes', 'timezone:all'],
                'phone' => ['nullable', 'string', 'max:32'],
                'email' => ['nullable', 'email'],
                'address' => ['nullable', 'string', 'max:255'],
                'city' => ['nullable', 'string', 'max:96'],
                'country' => ['nullable', 'string', 'size:2'],
                'latitude' => ['nullable', 'numeric', 'between:-90,90'],
                'longitude' => ['nullable', 'numeric', 'between:-180,180'],
                'tax_rate_bps' => ['sometimes', 'integer', 'min:0', 'max:5000'],
                'tax_inclusive' => ['sometimes', 'boolean'],
                'tax_on_delivery' => ['sometimes', 'boolean'],
                'delivery_enabled' => ['sometimes', 'boolean'],
                'pickup_enabled' => ['sometimes', 'boolean'],
                'dine_in_enabled' => ['sometimes', 'boolean'],
                'min_order_amount' => ['sometimes', 'integer', 'min:0'],
                'prep_time_minutes' => ['sometimes', 'integer', 'min:1', 'max:240'],
                'delivery_time_minutes' => ['sometimes', 'integer', 'min:1', 'max:240'],
                'scheduling_enabled' => ['sometimes', 'boolean'],
                'max_schedule_days' => ['sometimes', 'integer', 'min:0', 'max:30'],
                'accepting_orders' => ['sometimes', 'boolean'],
                'branding' => ['sometimes', 'array'],
                'branding.primary' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
                'branding.secondary' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
                'branding.radius' => ['nullable', 'in:none,sm,md,lg,full'],
                'branding.font' => ['nullable', 'in:jakarta,inter,serif,rounded'],
                'branding.button_style' => ['nullable', 'in:solid,outline,soft'],
                'social' => ['sometimes', 'array'], 'social.*' => ['nullable', 'url', 'max:255'],
            ]
        ));
        $r = $this->restaurant();
        $r->fill($data);
        $changes = AuditLogger::diff($r);
        $r->save();
        $this->audit->log('settings.updated', $r, $changes);
        CatalogCache::bump();

        return $this->show();
    }

    public function updateHours(Request $request): JsonResponse
    {
        $data = $request->validate([
            'hours' => ['required', 'array', 'size:7'],
            'hours.*.day_of_week' => ['required', 'integer', 'between:0,6', 'distinct'],
            'hours.*.is_closed' => ['required', 'boolean'],
            'hours.*.opens_at' => ['nullable', 'required_if:hours.*.is_closed,false', 'date_format:H:i'],
            'hours.*.closes_at' => ['nullable', 'required_if:hours.*.is_closed,false', 'date_format:H:i'],
            'special' => ['nullable', 'array', 'max:60'],
            'special.*.date' => ['required', 'date', 'distinct'],
            'special.*.is_closed' => ['required', 'boolean'],
            'special.*.opens_at' => ['nullable', 'date_format:H:i'],
            'special.*.closes_at' => ['nullable', 'date_format:H:i'],
            'special.*.note' => ['nullable', 'string', 'max:120'],
        ]);
        $r = $this->restaurant();
        DB::transaction(function () use ($r, $data) {
            foreach ($data['hours'] as $h) {
                $r->openingHours()->updateOrCreate(['day_of_week' => $h['day_of_week']], [
                    'is_closed' => $h['is_closed'], 'opens_at' => $h['is_closed'] ? null : $h['opens_at'], 'closes_at' => $h['is_closed'] ? null : $h['closes_at'],
                ]);
            }
            $r->specialHours()->delete();
            foreach ($data['special'] ?? [] as $s) {
                $r->specialHours()->create($s);
            }
        });
        $this->audit->log('settings.hours_updated', $r);

        return $this->show();
    }

    public function syncZones(Request $request): JsonResponse
    {
        $data = $request->validate([
            'zones' => ['present', 'array', 'max:30'],
            'zones.*.id' => ['nullable', 'integer'],
            'zones.*.name' => ['required', 'string', 'max:60'],
            'zones.*.fee' => ['required', 'integer', 'min:0'],
            'zones.*.min_order_amount' => ['nullable', 'integer', 'min:0'],
            'zones.*.free_delivery_over' => ['nullable', 'integer', 'min:0'],
            'zones.*.max_distance_km' => ['nullable', 'numeric', 'min:0', 'max:200'],
            'zones.*.extra_minutes' => ['nullable', 'integer', 'min:0', 'max:180'],
            'zones.*.is_active' => ['boolean'],
        ]);
        $r = $this->restaurant();
        DB::transaction(function () use ($r, $data) {
            $kept = [];
            foreach ($data['zones'] as $i => $z) {
                $zone = isset($z['id']) ? $r->deliveryZones()->whereKey($z['id'])->first() : null;
                $zone ??= new DeliveryZone(['restaurant_id' => $r->id]);
                $zone->fill($z + ['sort' => $i, 'restaurant_id' => $r->id, 'min_order_amount' => $z['min_order_amount'] ?? 0, 'extra_minutes' => $z['extra_minutes'] ?? 0])->save();
                $kept[] = $zone->id;
            }
            $r->deliveryZones()->whereNotIn('id', $kept)->delete();
        });
        $this->audit->log('settings.zones_updated', $r);

        return $this->show();
    }

    public function storeTable(Request $request): JsonResponse
    {
        $r = $this->restaurant();
        $data = $request->validate([
            'number' => ['required', 'string', 'max:16', Rule::unique('dining_tables')->where('restaurant_id', $r->id)],
            'label' => ['nullable', 'string', 'max:60'],
        ]);
        $table = $r->tables()->create($data + ['qr_token' => Str::lower(Str::random(20)), 'is_active' => true]);

        return $this->ok($table, 'Table added.', 201);
    }

    public function updateTable(Request $request, DiningTable $table): JsonResponse
    {
        abort_unless($table->restaurant_id === $this->restaurant()->id, 404);
        $data = $request->validate(['label' => ['nullable', 'string', 'max:60'], 'is_active' => ['sometimes', 'boolean'], 'regenerate' => ['sometimes', 'boolean']]);
        if ($data['regenerate'] ?? false) {
            $table->qr_token = Str::lower(Str::random(20)); // invalidates printed QR codes
        }
        $table->fill(collect($data)->except('regenerate')->all())->save();

        return $this->ok($table);
    }

    public function destroyTable(DiningTable $table): JsonResponse
    {
        abort_unless($table->restaurant_id === $this->restaurant()->id, 404);
        $table->delete();

        return $this->ok(null, 'Table removed.');
    }

    /**
     * Image upload. Validates real MIME (finfo), extension, size and dimensions; filename is
     * generated server-side; GD re-encodes to WebP variants.
     */
    public function upload(Request $request, ImageService $images): JsonResponse
    {
        $data = $request->validate([
            'file' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120',
                'dimensions:min_width=200,min_height=200,max_width=6000,max_height=6000'],
            'folder' => ['required', 'in:products,ingredients,categories,branding'],
        ]);
        $path = $images->store($data['file'], $data['folder']);

        return $this->ok(['path' => $path, 'image' => Media::image($path)], 'Image uploaded.', 201);
    }
}
