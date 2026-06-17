import { useLoaderData, useSubmit } from "react-router";
import { authenticate } from "../shopify.server";
import { Page, Layout, Card, Text, BlockStack, Grid, TextField, IndexTable, Badge } from "@shopify/polaris";
import { useState, useEffect } from "react";

// 1. BACKEND LOADER (Aggregates status counts and searches products)
export async function loader({ request }) {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const searchQuery = url.searchParams.get("query") || "";

  try {
    const activeCountRes = await admin.graphql(`
      query {
        productsCount(query: "status:active") {
          count
        }
      }
    `);
    const draftCountRes = await admin.graphql(`
      query {
        productsCount(query: "status:draft") {
          count
        }
      }
    `);
    const archivedCountRes = await admin.graphql(`
      query {
        productsCount(query: "status:archived") {
          count
        }
      }
    `);
    const totalCountRes = await admin.graphql(`
      query {
        productsCount {
          count
        }
      }
    `);

    const activeCountData = await activeCountRes.json();
    const draftCountData = await draftCountRes.json();
    const archivedCountData = await archivedCountRes.json();
    const totalCountData = await totalCountRes.json();

    const productsRes = await admin.graphql(`
      query getProducts($query: String) {
        products(first: 10, query: $query) {
          edges {
            node {
              id
              title
              status
              vendor
              variants(first: 1) {
                edges {
                  node {
                    id
                    price
                  }
                }
              }
            }
          }
        }
      }
    `, {
      variables: {
        query: searchQuery ? `title:*${searchQuery}*` : undefined
      }
    });

    const productsData = await productsRes.json();
    const products = productsData?.data?.products?.edges.map(edge => edge.node) || [];

    return {
      activeCount: activeCountData?.data?.productsCount?.count || 0,
      draftCount: draftCountData?.data?.productsCount?.count || 0,
      archivedCount: archivedCountData?.data?.productsCount?.count || 0,
      totalCount: totalCountData?.data?.productsCount?.count || 0,
      products,
      searchQuery
    };
  } catch (error) {
    console.error("Loader error:", error);
    return {
      activeCount: 0,
      draftCount: 0,
      archivedCount: 0,
      totalCount: 0,
      products: [],
      searchQuery
    };
  }
}

// 2. FRONTEND UI
export default function Index() {
  const { activeCount, draftCount, archivedCount, totalCount, products, searchQuery } = useLoaderData();
  const submit = useSubmit();
  const [searchValue, setSearchValue] = useState(searchQuery);

  useEffect(() => {
    setSearchValue(searchQuery);
  }, [searchQuery]);

  const handleSearch = (value) => {
    setSearchValue(value);
    submit({ query: value }, { method: "GET" });
  };

  const rowMarkup = products.map(
    (product, index) => {
      const defaultVariant = product.variants?.edges[0]?.node;
      const currentPrice = defaultVariant?.price ? `$${defaultVariant.price}` : "N/A";

      return (
        <IndexTable.Row
          id={product.id}
          key={product.id}
          position={index}
        >
          <IndexTable.Cell>
            <Text variant="bodyMd" fontWeight="bold" as="span">
              {product.title}
            </Text>
          </IndexTable.Cell>
          <IndexTable.Cell>
            <Badge tone={
              product.status === "ACTIVE" ? "success" : 
              product.status === "DRAFT" ? "warning" : "info"
            }>
              {product.status}
            </Badge>
          </IndexTable.Cell>
          <IndexTable.Cell>
            <Text as="span">{currentPrice}</Text>
          </IndexTable.Cell>
          <IndexTable.Cell>{product.vendor}</IndexTable.Cell>
        </IndexTable.Row>
      );
    }
  );

  return (
    <Page title="Inventory Overview" subtitle="Real-time stock levels, statuses, and quick search.">
      <Layout>
        {/* Analytics Cards */}
        <Layout.Section>
          <Grid>
            <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3 }}>
              <Card>
                <BlockStack gap="100">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Total Products</Text>
                    <span style={{ fontSize: "20px" }}>📦</span>
                  </div>
                  <Text as="p" variant="heading2xl">{totalCount}</Text>
                </BlockStack>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3 }}>
              <Card>
                <BlockStack gap="100">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Active Products</Text>
                    <span style={{ fontSize: "20px" }}>🟢</span>
                  </div>
                  <Text as="p" variant="heading2xl" tone="success">{activeCount}</Text>
                </BlockStack>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3 }}>
              <Card>
                <BlockStack gap="100">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Draft Products</Text>
                    <span style={{ fontSize: "20px" }}>📝</span>
                  </div>
                  <Text as="p" variant="heading2xl" tone="caution">{draftCount}</Text>
                </BlockStack>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3 }}>
              <Card>
                <BlockStack gap="100">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Archived Products</Text>
                    <span style={{ fontSize: "20px" }}>📁</span>
                  </div>
                  <Text as="p" variant="heading2xl" tone="info">{archivedCount}</Text>
                </BlockStack>
              </Card>
            </Grid.Cell>
          </Grid>
        </Layout.Section>

        {/* Product List */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <TextField
                label="Search Products"
                labelHidden
                placeholder="Search products by title..."
                value={searchValue}
                onChange={handleSearch}
                autoComplete="off"
                clearButton
                onClearButtonClick={() => handleSearch("")}
              />

              <IndexTable
                resourceName={{ singular: "product", plural: "products" }}
                itemCount={products.length}
                headings={[
                  { title: "Product" },
                  { title: "Status" },
                  { title: "Price" },
                  { title: "Vendor" },
                ]}
                selectable={false}
              >
                {rowMarkup}
              </IndexTable>
              {products.length === 0 && (
                <div style={{ textAlign: "center", padding: "24px" }}>
                  <Text as="p" tone="subdued">No products found matching your search.</Text>
                </div>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}