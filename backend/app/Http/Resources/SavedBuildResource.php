<?php

namespace App\Http\Resources;

use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SavedBuildResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'share_token' => $this->share_token,
            'is_favorite' => $this->is_favorite,
            'configuration' => $this->configuration,
            'product' => [
                'id' => $this->product->id,
                'slug' => $this->product->slug,
                'name' => $this->product->translate('name'),
                'image' => Media::image($this->product->image_path),
                'category_slug' => $this->product->category?->slug,
            ],
            'author' => $this->user ? explode(' ', $this->user->name)[0] : null,
            'created_at' => $this->created_at->toIso8601String(),
        ];
    }
}
