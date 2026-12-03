<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

class SeoTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildCatalog();
        Storage::fake('public');
    }

    public function test_sitemap_lists_menu_products_and_builder_urls(): void
    {
        $res = $this->get('/sitemap.xml')->assertOk()->assertHeader('Content-Type', 'application/xml');
        $this->assertStringContainsString('/menu/burgers/test-burger', $res->getContent());
        $this->assertStringContainsString('/build/test-burger', $res->getContent());
    }

    public function test_robots_blocks_indexing_outside_production(): void
    {
        $this->get('/robots.txt')->assertOk()->assertSee('Disallow: /');
    }

    public function test_product_page_shell_has_server_side_meta_and_structured_data(): void
    {
        $html = $this->get('/menu/burgers/test-burger')->assertOk()->getContent();
        $this->assertStringContainsString('<title>Test Burger', $html);
        $this->assertStringContainsString('"@type":"MenuItem"', $html);
        $this->assertStringContainsString('"@type":"BreadcrumbList"', $html);
        $this->assertStringNotContainsString('aggregateRating', $html); // no reviews → no invented rating
    }

    public function test_seo_api_and_default_og_image(): void
    {
        $this->getJson('/api/v1/seo?path=/faq')->assertOk()->assertJsonPath('data.json_ld.0.@type', 'FAQPage');
        $this->get('/og-default.png')->assertOk()->assertHeader('Content-Type', 'image/png');
    }
}
