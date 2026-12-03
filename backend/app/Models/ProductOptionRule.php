<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;

class ProductOptionRule extends Model
{
    use HasTranslations;

    public const EXCLUDES = 'excludes';
    public const REQUIRES = 'requires';

    protected array $translatable = ['message'];

    protected $fillable = ['product_id', 'type', 'option_id', 'target_option_id', 'message'];

    protected function casts(): array
    {
        return ['message' => 'array'];
    }
}
