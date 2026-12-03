<?php

namespace App\Models;

use App\Enums\Role;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    /** `role` is deliberately NOT fillable – it can only be changed by staff management code. */
    protected $fillable = ['name', 'email', 'phone', 'password', 'locale', 'notification_preferences', 'marketing_opt_in'];

    protected $hidden = ['password', 'remember_token'];

    /** Mirror DB defaults so freshly created models are complete without a refetch. */
    protected $attributes = ['role' => 'customer', 'locale' => 'en', 'marketing_opt_in' => false];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'role' => Role::class,
            'notification_preferences' => 'array',
            'marketing_opt_in' => 'boolean',
        ];
    }

    public function addresses(): HasMany { return $this->hasMany(Address::class); }
    public function orders(): HasMany { return $this->hasMany(Order::class); }
    public function savedBuilds(): HasMany { return $this->hasMany(SavedBuild::class); }
    public function reviews(): HasMany { return $this->hasMany(Review::class); }

    public function favoriteProducts(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'favorites')->withPivot('created_at');
    }

    public function isStaff(): bool
    {
        return $this->role?->isStaff() ?? false;
    }

    public function hasPermission(string $permission): bool
    {
        $perms = $this->role?->permissions() ?? [];

        return in_array('*', $perms, true) || in_array($permission, $perms, true);
    }

    /** @return list<string> */
    public function permissionList(): array
    {
        $perms = $this->role?->permissions() ?? [];

        return in_array('*', $perms, true) ? config('permissions.all') : $perms;
    }

    public function routeNotificationForWhatsapp(): ?string
    {
        return $this->phone;
    }

    public function wantsNotification(string $channel): bool
    {
        $prefs = $this->notification_preferences ?? [];

        return (bool) ($prefs[$channel] ?? true);
    }
}
