<?php

namespace App\Http\Controllers\Admin;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ContactMessage;
use App\Models\User;
use App\Services\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/** Customers (read), staff accounts (admin only), audit log, support inbox, staff notifications. */
class PeopleController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function customers(Request $request): JsonResponse
    {
        $q = $request->validate(['q' => ['nullable', 'string', 'max:80']])['q'] ?? null;
        $page = User::where('role', Role::Customer->value)
            ->when($q, fn ($query) => $query->where(fn ($w) => $w->where('name', 'like', "%$q%")->orWhere('email', 'like', "%$q%")->orWhere('phone', 'like', "%$q%")))
            ->withCount('orders')->withSum(['orders' => fn ($o) => $o->whereNotIn('status', ['cancelled', 'rejected', 'refunded'])], 'total')
            ->latest()->paginate(25);

        return $this->ok($page->getCollection()->map(fn ($u) => [
            'id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'phone' => $u->phone, 'orders' => $u->orders_count,
            'lifetime_value' => (int) ($u->orders_sum_total ?? 0), 'joined_at' => $u->created_at->toIso8601String(),
            'marketing_opt_in' => $u->marketing_opt_in,
        ]), meta: ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()]);
    }

    public function staff(): JsonResponse
    {
        return $this->ok(User::where('role', '!=', Role::Customer->value)->orderBy('role')->orderBy('name')->get()
            ->map(fn ($u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'phone' => $u->phone, 'role' => $u->role->value]));
    }

    public function storeStaff(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:32'],
            'role' => ['required', Rule::in(['admin', 'manager', 'kitchen', 'driver'])],
            'password' => ['required', Password::min(10)->letters()->numbers()],
        ]);
        $user = User::create(collect($data)->except('role')->all());
        $user->forceFill(['role' => $data['role'], 'email_verified_at' => now()])->save();
        $this->audit->log('staff.created', $user, ['role' => [null, $data['role']]]);

        return $this->ok(['id' => $user->id], 'Staff account created.', 201);
    }

    public function updateStaff(Request $request, User $user): JsonResponse
    {
        abort_if($user->role === Role::Customer, 404);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:32'],
            'role' => ['sometimes', Rule::in(['admin', 'manager', 'kitchen', 'driver'])],
        ]);
        abort_if($user->id === $request->user()->id && isset($data['role']) && $data['role'] !== 'admin', 422, 'You can\'t remove your own admin role.');
        $user->fill(collect($data)->except('role')->all());
        if (isset($data['role'])) {
            $user->role = Role::from($data['role']);
        }
        $changes = AuditLogger::diff($user);
        $user->save();
        if (isset($changes['role'])) {
            $user->tokens()->delete(); // force re-login with new abilities
        }
        $this->audit->log('staff.updated', $user, $changes);

        return $this->ok(null, 'Staff account updated.');
    }

    public function destroyStaff(Request $request, User $user): JsonResponse
    {
        abort_if($user->role === Role::Customer || $user->id === $request->user()->id, 422, 'This account can\'t be removed here.');
        $user->tokens()->delete();
        $user->delete();
        $this->audit->log('staff.deleted', $user);

        return $this->ok(null, 'Staff account removed.');
    }

    public function audit(Request $request): JsonResponse
    {
        $f = $request->validate(['action' => ['nullable', 'string', 'max:40'], 'type' => ['nullable', 'string', 'max:40']]);
        $page = AuditLog::with('user:id,name')
            ->when($f['action'] ?? null, fn ($q, $v) => $q->where('action', 'like', "$v%"))
            ->when($f['type'] ?? null, fn ($q, $v) => $q->where('auditable_type', $v))
            ->latest('id')->paginate(40);

        return $this->ok($page->getCollection()->map(fn ($l) => [
            'id' => $l->id, 'action' => $l->action, 'type' => $l->auditable_type, 'subject_id' => $l->auditable_id, 'label' => $l->label,
            'changes' => $l->changes, 'user' => $l->user?->name, 'ip' => $l->ip_address, 'at' => $l->created_at->toIso8601String(),
        ]), meta: ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()]);
    }

    public function messages(): JsonResponse
    {
        $page = ContactMessage::latest()->paginate(25);

        return $this->ok($page->getCollection(), meta: ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()]);
    }

    public function resolveMessage(ContactMessage $message): JsonResponse
    {
        $message->forceFill(['resolved_at' => now()])->save();

        return $this->ok(null, 'Marked as resolved.');
    }

    public function notifications(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->ok([
            'unread' => $user->unreadNotifications()->count(),
            'items' => $user->notifications()->latest()->limit(40)->get()->map(fn ($n) => [
                'id' => $n->id, 'data' => $n->data, 'read' => $n->read_at !== null, 'created_at' => $n->created_at->toIso8601String(),
            ]),
        ]);
    }

    public function readNotifications(Request $request): JsonResponse
    {
        $request->user()->unreadNotifications->markAsRead();

        return $this->ok(null);
    }
}
