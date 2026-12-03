<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Auth\Events\Registered;
use Illuminate\Auth\Events\Verified;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:32'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)->letters()->numbers()],
            'locale' => ['nullable', 'in:en,ar'],
            'marketing_opt_in' => ['nullable', 'boolean'],
        ]);

        $user = User::create([
            'name' => strip_tags($data['name']),
            'email' => strtolower($data['email']),
            'phone' => $data['phone'] ?? null,
            'password' => $data['password'],
            'locale' => $data['locale'] ?? app()->getLocale(),
            'marketing_opt_in' => (bool) ($data['marketing_opt_in'] ?? false),
        ]);
        // role column defaults to "customer"; it is not mass-assignable.
        event(new Registered($user));

        return $this->ok($this->tokenPayload($user), 'Welcome!', 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string'], 'device' => ['nullable', 'string', 'max:60']]);
        $user = User::where('email', strtolower($data['email']))->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            // Same response for unknown email and wrong password (no account enumeration).
            throw ValidationException::withMessages(['email' => __('auth.failed')]);
        }

        return $this->ok($this->tokenPayload($user, $data['device'] ?? 'web'));
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return $this->ok(null, 'Signed out.');
    }

    public function me(Request $request): JsonResponse
    {
        return $this->ok(new UserResource($request->user()));
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:32'],
            'locale' => ['sometimes', 'in:en,ar'],
            'marketing_opt_in' => ['sometimes', 'boolean'],
            'notification_preferences' => ['sometimes', 'array'],
            'notification_preferences.email' => ['boolean'],
            'notification_preferences.push' => ['boolean'],
            'notification_preferences.whatsapp' => ['boolean'],
        ]);
        if (isset($data['name'])) {
            $data['name'] = strip_tags($data['name']);
        }
        $user->fill($data)->save();

        return $this->ok(new UserResource($user), 'Profile updated.');
    }

    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'current_password:sanctum'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)->letters()->numbers()],
        ]);
        $user = $request->user();
        $user->forceFill(['password' => $data['password']])->save();
        // Revoke every other session.
        $user->tokens()->where('id', '!=', $user->currentAccessToken()?->id)->delete();

        return $this->ok(null, 'Password changed.');
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email']]);
        Password::sendResetLink(['email' => strtolower($request->string('email'))]);

        // Always the same answer, whether or not the email exists.
        return $this->ok(null, 'If an account exists for that email, a reset link is on its way.');
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)->letters()->numbers()],
        ]);

        $status = Password::reset($data, function (User $user, string $password) {
            $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
            $user->tokens()->delete();
            event(new PasswordReset($user));
        });

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => __($status)]);
        }

        return $this->ok(null, 'Password reset. You can sign in now.');
    }

    public function sendVerification(Request $request): JsonResponse
    {
        if (! $request->user()->hasVerifiedEmail()) {
            $request->user()->sendEmailVerificationNotification();
        }

        return $this->ok(null, 'Verification email sent.');
    }

    /** Signed link from the verification email; redirects back to the storefront. */
    public function verify(Request $request, int $id, string $hash): RedirectResponse
    {
        abort_unless($request->hasValidSignature(), 403, 'This link has expired.');
        $user = User::findOrFail($id);
        abort_unless(hash_equals(sha1($user->getEmailForVerification()), $hash), 403);
        if (! $user->hasVerifiedEmail() && $user->markEmailAsVerified()) {
            event(new Verified($user));
        }

        return redirect()->away(rtrim(config('stack.frontend_url'), '/').'/account?verified=1');
    }

    private function tokenPayload(User $user, string $device = 'web'): array
    {
        $abilities = $user->role === Role::Customer ? ['customer'] : ['customer', 'staff'];

        return [
            'token' => $user->createToken($device, $abilities, now()->addDays(30))->plainTextToken,
            'user' => (new UserResource($user))->resolve(),
        ];
    }
}
