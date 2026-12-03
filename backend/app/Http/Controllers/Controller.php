<?php

namespace App\Http\Controllers;

use App\Services\Restaurant\RestaurantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Pagination\LengthAwarePaginator;

abstract class Controller
{
    use \Illuminate\Foundation\Auth\Access\AuthorizesRequests;

    /** Consistent success envelope: {success, data, message?, meta?}. */
    protected function ok(mixed $data = null, ?string $message = null, int $status = 200, array $meta = []): JsonResponse
    {
        if ($data instanceof JsonResource) {
            $data = $data->resolve(request());
        }

        $body = ['success' => true, 'data' => $data];
        if ($message !== null) {
            $body['message'] = $message;
        }
        if ($meta) {
            $body['meta'] = $meta;
        }

        return response()->json($body, $status);
    }

    protected function paginated(LengthAwarePaginator $page, string $resource): JsonResponse
    {
        return $this->ok($resource::collection($page->getCollection())->resolve(request()), meta: [
            'current_page' => $page->currentPage(),
            'last_page' => $page->lastPage(),
            'per_page' => $page->perPage(),
            'total' => $page->total(),
        ]);
    }

    protected function restaurant(): \App\Models\Restaurant
    {
        return app(RestaurantContext::class)->current();
    }
}
