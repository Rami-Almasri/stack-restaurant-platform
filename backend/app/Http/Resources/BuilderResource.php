<?php

namespace App\Http\Resources;

use App\Services\Builder\ConfigurationResolver;
use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Complete Food Composition Engine payload for one product (see BUILDER.md). */
class BuilderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $resolver = app(ConfigurationResolver::class);

        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->translate('name'),
            'description' => $this->translate('description'),
            'type' => $this->type,
            'template' => $this->builder_template->value,
            'layout' => $this->builder_template->layout(),
            'is_customizable' => $this->is_customizable,
            'base_price' => $this->base_price,
            'compare_at_price' => $this->compare_at_price,
            'base_calories' => $this->base_calories,
            'config_version' => $this->config_version,
            'available' => $this->is_active,
            'image' => Media::image($this->image_path),
            'groups' => $this->optionGroups->map(fn ($g) => [
                'id' => $g->id,
                'name' => $g->translate('name'),
                'description' => $g->translate('description'),
                'step' => $g->step,
                'selection' => $g->selection->value,
                'min_select' => $g->min_select,
                'max_select' => $g->selection->value === 'single' ? 1 : $g->max_select,
                'free_selections' => $g->free_selections,
                'required' => $g->isRequired(),
                'options' => IngredientOptionResource::collection($g->options->where('is_active', true)->values())->resolve(),
            ])->values(),
            'rules' => $this->rules->map(fn ($r) => [
                'type' => $r->type,
                'option_id' => $r->option_id,
                'target_option_id' => $r->target_option_id,
                'message' => $r->translate('message'),
            ])->values(),
            'presets' => $this->presets->map(fn ($p) => [
                'id' => $p->id,
                'name' => $p->translate('name'),
                'description' => $p->translate('description'),
                'configuration' => $p->configuration,
                'is_chef_pick' => $p->is_chef_pick,
            ])->values(),
            'slots' => $this->comboSlots->map(fn ($s) => [
                'id' => $s->id,
                'name' => $s->translate('name'),
                'choices' => $s->choices->map(fn ($c) => [
                    'product_id' => $c->product_id,
                    'extra_price' => $c->extra_price,
                    'is_default' => $c->is_default,
                    'product' => (new self($c->product))->resolve(),
                ])->values(),
            ])->values(),
            'default_configuration' => $resolver->defaultConfiguration($this->resource),
        ];
    }
}
