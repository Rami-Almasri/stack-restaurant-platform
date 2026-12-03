<?php

namespace Tests\Feature;

use App\Services\Builder\ConfigurationResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

/** The same cases run in the React engine tests — the two engines must agree exactly. */
class SharedPricingFixtureTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    public static function cases(): array
    {
        $fx = json_decode(file_get_contents(__DIR__.'/../../../shared/fixtures/pricing-cases.json'), true);

        return collect($fx['cases'])->mapWithKeys(fn ($c) => [$c['name'] => [$c]])->all();
    }

    #[DataProvider('cases')]
    public function test_engine_matches_shared_fixture(array $case): void
    {
        $this->buildCatalog();
        $resolved = app(ConfigurationResolver::class)->resolve($this->burger->fresh(), $this->config($case['options']));

        $this->assertSame($case['expected']['valid'], $resolved->isValid(), json_encode($resolved->issues));
        if ($case['expected']['valid']) {
            $this->assertSame($case['expected']['unit_price'], $resolved->unitPrice());
            $this->assertSame($case['expected']['calories'], $resolved->nutrition['calories']);
        } else {
            $this->assertContains($case['expected']['issue'], array_column($resolved->issues, 'code'));
        }
    }
}
