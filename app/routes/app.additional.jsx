import { useLoaderData, useSubmit } from "react-router";
import { authenticate } from "../shopify.server";
import { Page, Layout, Card, Text, BlockStack, Grid, TextField, IndexTable, Badge, Tabs, Select, Modal, ProgressBar, Box } from "@shopify/polaris";
import { useState, useEffect, useCallback } from "react";

// 1. BACKEND LOADER (Queries Shopify GraphQL Admin API for product variants, pricing, and inventory)
export async function loader({ request }) {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const searchQuery = url.searchParams.get("query") || "";

  try {
    const response = await admin.graphql(`
      query getProductsInventory($query: String) {
        products(first: 50, query: $query) {
          edges {
            node {
              id
              title
              productType
              vendor
              totalInventory
              variants(first: 10) {
                edges {
                  node {
                    id
                    title
                    price
                    inventoryQuantity
                    sku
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

    const data = await response.json();
    const products = data?.data?.products?.edges.map(edge => edge.node) || [];
    return { products, searchQuery };
  } catch (error) {
    console.error("Loader error:", error);
    return { products: [], searchQuery };
  }
}

// 2. FRONTEND UI
export default function InventoryManagement() {
  const { products, searchQuery } = useLoaderData();
  const submit = useSubmit();
  const [searchValue, setSearchValue] = useState(searchQuery);
  const [selectedTab, setSelectedTab] = useState(0);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [sortKey, setSortKey] = useState("title");
  const [sortDirection, setSortDirection] = useState("asc");

  useEffect(() => {
    setSearchValue(searchQuery);
  }, [searchQuery]);

  const handleSearch = (value) => {
    setSearchValue(value);
    submit({ query: value }, { method: "GET" });
  };

  const handleTabChange = useCallback(
    (selectedTabIndex) => setSelectedTab(selectedTabIndex),
    [],
  );

  const handleRefresh = () => {
    submit({ query: searchValue }, { method: "GET" });
  };

  const handleExportCSV = () => {
    const headers = ["Product Name", "Inventory Quantity", "Status", "Product Type", "Vendor", "Total Value"];
    const rows = products.map(p => {
      const qty = p.totalInventory ?? 0;
      const status = qty === 0 ? "Out Of Stock" : qty < 10 ? "Low Stock" : "In Stock";
      
      let val = 0;
      p.variants?.edges?.forEach(edge => {
        const vQty = edge.node.inventoryQuantity ?? 0;
        const vPrice = parseFloat(edge.node.price || "0");
        val += vQty * vPrice;
      });

      return [
        `"${p.title.replace(/"/g, '""')}"`,
        qty,
        status,
        `"${(p.productType || "").replace(/"/g, '""')}"`,
        `"${(p.vendor || "").replace(/"/g, '""')}"`,
        `$${val.toFixed(2)}`
      ];
    });
    const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "inventory_report.csv");
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 1. Calculate Summary Stats
  let totalUnits = 0;
  let totalValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let inStockCount = 0;

  products.forEach(p => {
    const qty = p.totalInventory ?? 0;
    totalUnits += qty;
    
    // Sum pricing value
    p.variants?.edges?.forEach(edge => {
      const vQty = edge.node.inventoryQuantity ?? 0;
      const vPrice = parseFloat(edge.node.price || "0");
      totalValue += vQty * vPrice;
    });

    if (qty === 0) {
      outOfStockCount++;
    } else if (qty < 10) {
      lowStockCount++;
    } else {
      inStockCount++;
    }
  });

  // 2. Analytics
  let highestStockProduct = null;
  let lowestStockProduct = null;

  products.forEach(p => {
    const qty = p.totalInventory ?? 0;
    if (!highestStockProduct || qty > (highestStockProduct.totalInventory ?? 0)) {
      highestStockProduct = p;
    }
    if (!lowestStockProduct || qty < (lowestStockProduct.totalInventory ?? 0)) {
      lowestStockProduct = p;
    }
  });

  const avgInventory = products.length > 0 ? (totalUnits / products.length).toFixed(1) : 0;

  // 3. Stacked progress bar calculations
  const totalProductsCount = products.length || 1;
  const inStockPct = Math.round((inStockCount / totalProductsCount) * 100);
  const lowStockPct = Math.round((lowStockCount / totalProductsCount) * 100);
  const outOfStockPct = Math.round((outOfStockCount / totalProductsCount) * 100);

  // 4. Top 5 highest stock items
  const topProducts = [...products]
    .sort((a, b) => (b.totalInventory ?? 0) - (a.totalInventory ?? 0))
    .slice(0, 5);
  const maxInventory = Math.max(...topProducts.map(p => p.totalInventory ?? 0), 1);

  // 5. Audit history logs
  const mockHistory = [
    { id: "h1", product: "Classic Leather Jacket", change: "+15 Units", reason: "Restocked from supplier", date: "Today, 10:15 AM", user: "Admin User" },
    { id: "h2", product: "Running Shoes Black", change: "-1 Unit", reason: "Order #1024 fulfillment", date: "Today, 09:30 AM", user: "Shopify System" },
    { id: "h3", product: "Wool Blend Scarf", change: "-2 Units", reason: "Damaged inventory write-off", date: "Yesterday, 04:45 PM", user: "Manager Bob" },
    { id: "h4", product: "Canvas Backpack", change: "+5 Units", reason: "Customer return restocked", date: "Yesterday, 11:20 AM", user: "Admin User" },
    { id: "h5", product: "Wool Blend Scarf", change: "+20 Units", reason: "Reordered from vendor", date: "June 16, 2026", user: "Purchasing Dept" },
  ];

  // 6. Filter products based on selected tab
  const filteredProducts = products.filter(p => {
    const qty = p.totalInventory ?? 0;
    if (selectedTab === 0) return true;
    if (selectedTab === 1) return qty >= 10;
    if (selectedTab === 2) return qty > 0 && qty < 10;
    if (selectedTab === 3) return qty === 0;
    return true;
  });

  // 7. Sort products
  const sortedProducts = [...filteredProducts].sort((a, b) => {
    let valA, valB;
    if (sortKey === "title") {
      valA = a.title.toLowerCase();
      valB = b.title.toLowerCase();
    } else if (sortKey === "quantity") {
      valA = a.totalInventory ?? 0;
      valB = b.totalInventory ?? 0;
    } else if (sortKey === "price") {
      valA = parseFloat(a.variants?.edges[0]?.node?.price || "0");
      valB = parseFloat(b.variants?.edges[0]?.node?.price || "0");
    }
    if (valA < valB) return sortDirection === "asc" ? -1 : 1;
    if (valA > valB) return sortDirection === "asc" ? 1 : -1;
    return 0;
  });

  const rowMarkup = sortedProducts.map((product, index) => {
    const qty = product.totalInventory ?? 0;
    let badgeTone = "success";
    let badgeText = "In Stock";

    if (qty === 0) {
      badgeTone = "critical";
      badgeText = "Out Of Stock";
    } else if (qty < 10) {
      badgeTone = "warning";
      badgeText = "Low Stock";
    }

    const price = product.variants?.edges[0]?.node?.price 
      ? `$${parseFloat(product.variants.edges[0].node.price).toFixed(2)}` 
      : "N/A";

    return (
      <IndexTable.Row id={product.id} key={product.id} position={index}>
        <IndexTable.Cell>
          <button 
            onClick={() => setSelectedProduct(product)}
            style={{ 
              background: "none", 
              border: "none", 
              padding: 0, 
              color: "#005ea2", 
              textDecoration: "underline", 
              cursor: "pointer",
              fontWeight: "bold",
              textAlign: "left"
            }}
          >
            {product.title}
          </button>
        </IndexTable.Cell>
        <IndexTable.Cell>{qty}</IndexTable.Cell>
        <IndexTable.Cell>
          <Badge tone={badgeTone}>{badgeText}</Badge>
        </IndexTable.Cell>
        <IndexTable.Cell>{price}</IndexTable.Cell>
        <IndexTable.Cell>{product.productType || "N/A"}</IndexTable.Cell>
        <IndexTable.Cell>{product.vendor}</IndexTable.Cell>
      </IndexTable.Row>
    );
  });

  const tabs = [
    { id: "all", content: "All Products" },
    { id: "in-stock", content: "In Stock" },
    { id: "low-stock", content: "Low Stock" },
    { id: "out-of-stock", content: "Out Of Stock" },
  ];

  return (
    <div style={{ paddingBottom: "100px", overflow: "visible" }}>
      <Page 
        title="Inventory Management" 
        subtitle="Manage, monitor variant stock levels and pricing values."
      primaryAction={{
        content: "Export Inventory CSV",
        onAction: handleExportCSV,
      }}
      secondaryActions={[
        {
          content: "Refresh Inventory",
          onAction: handleRefresh,
        }
      ]}
    >
      <Layout>
        {/* Analytics Highlights */}
        <Layout.Section>
          <Grid gap={{ xs: "100", md: "200", lg: "300" }}>
            <Grid.Cell columnSpan={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
              <Card>
                <div style={{ minHeight: "85px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Total Units</Text>
                  </div>
                  <Text as="p" variant="heading2xl">{totalUnits}</Text>
                </div>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
              <Card>
                <div style={{ minHeight: "85px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Total Value</Text>
                  </div>
                  <Text as="p" variant="heading2xl" tone="brand" style={{ whiteSpace: "nowrap" }}>
                    ${totalValue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </div>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 12, sm: 6, md: 4, lg: 2 }}>
              <Card>
                <div style={{ minHeight: "85px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <Text as="span" variant="bodySm" tone="subdued">In Stock (&gt;=10)</Text>
                  </div>
                  <Text as="p" variant="heading2xl" tone="success">{inStockCount}</Text>
                </div>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 12, sm: 6, md: 6, lg: 2 }}>
              <Card>
                <div style={{ minHeight: "85px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Low Stock (&lt;10)</Text>
                  </div>
                  <Text as="p" variant="heading2xl" tone="caution">{lowStockCount}</Text>
                </div>
              </Card>
            </Grid.Cell>
            <Grid.Cell columnSpan={{ xs: 12, sm: 12, md: 6, lg: 2 }}>
              <Card>
                <div style={{ minHeight: "85px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <Text as="span" variant="bodySm" tone="subdued">Out Of Stock</Text>
                  </div>
                  <Text as="p" variant="heading2xl" tone="critical">{outOfStockCount}</Text>
                </div>
              </Card>
            </Grid.Cell>
          </Grid>
        </Layout.Section>

        {/* Stock Status Distribution Chart (Full Width Layout) */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <div style={{ textAlign: "center", marginBottom: "4px" }}>
                <Text as="h3" variant="headingSm">Stock Status Distribution</Text>
              </div>
              <div style={{ display: "flex", height: "18px", borderRadius: "9px", overflow: "hidden", backgroundColor: "#f1f2f4", width: "100%", maxWidth: "800px", margin: "0 auto" }}>
                {inStockPct > 0 && <div style={{ width: `${inStockPct}%`, backgroundColor: "#107b55" }} title={`In Stock: ${inStockPct}%`} />}
                {lowStockPct > 0 && <div style={{ width: `${lowStockPct}%`, backgroundColor: "#b58100" }} title={`Low Stock: ${lowStockPct}%`} />}
                {outOfStockPct > 0 && <div style={{ width: `${outOfStockPct}%`, backgroundColor: "#bf0711" }} title={`Out Of Stock: ${outOfStockPct}%`} />}
              </div>
              <div style={{ display: "flex", justifyContent: "center", gap: "32px", fontSize: "13px", color: "#61646a", flexWrap: "wrap", margin: "4px 0" }}>
                <span style={{ whiteSpace: "nowrap" }}>🟢 In Stock ({inStockPct}%)</span>
                <span style={{ whiteSpace: "nowrap" }}>🟡 Low Stock ({lowStockPct}%)</span>
                <span style={{ whiteSpace: "nowrap" }}>🔴 Out Of Stock ({outOfStockPct}%)</span>
              </div>
              
              <hr style={{ border: "0.5px solid #e1e3e5", margin: "12px 0" }} />
              
              <Grid gap={{ xs: "200", sm: "300" }}>
                <Grid.Cell columnSpan={{ xs: 12, sm: 4 }}>
                  <div style={{ textAlign: "center", padding: "8px 0" }}>
                    <BlockStack gap="100">
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <Text as="span" variant="bodyXs" tone="subdued">Highest Stock Item</Text>
                      </div>
                      <Text as="p" variant="bodyMd" fontWeight="bold" style={{ overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 1, WebkitBoxOrient: "vertical" }}>
                        {highestStockProduct?.title || "N/A"}
                      </Text>
                      <Text as="p" variant="bodyXs" tone="subdued">({highestStockProduct?.totalInventory ?? 0} units)</Text>
                    </BlockStack>
                  </div>
                </Grid.Cell>
                <Grid.Cell columnSpan={{ xs: 12, sm: 4 }}>
                  <div style={{ textAlign: "center", padding: "8px 0" }}>
                    <BlockStack gap="100">
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <Text as="span" variant="bodyXs" tone="subdued">Lowest Stock Item</Text>
                      </div>
                      <Text as="p" variant="bodyMd" fontWeight="bold" style={{ overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 1, WebkitBoxOrient: "vertical" }}>
                        {lowestStockProduct?.title || "N/A"}
                      </Text>
                      <Text as="p" variant="bodyXs" tone="subdued">({lowestStockProduct?.totalInventory ?? 0} units)</Text>
                    </BlockStack>
                  </div>
                </Grid.Cell>
                <Grid.Cell columnSpan={{ xs: 12, sm: 4 }}>
                  <div style={{ textAlign: "center", padding: "8px 0" }}>
                    <BlockStack gap="100">
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <Text as="span" variant="bodyXs" tone="subdued">Average Stock</Text>
                      </div>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{avgInventory} Units</Text>
                      <Text as="p" variant="bodyXs" tone="subdued">(per product listing)</Text>
                    </BlockStack>
                  </div>
                </Grid.Cell>
              </Grid>
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Product List, Search, and Tabs */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ flex: 1, minWidth: "250px" }}>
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
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <Select
                    label="Sort by"
                    labelHidden
                    options={[
                      { label: "Sort by Name", value: "title" },
                      { label: "Sort by Quantity", value: "quantity" },
                      { label: "Sort by Price", value: "price" },
                    ]}
                    value={sortKey}
                    onChange={setSortKey}
                  />
                  <Select
                    label="Sort order"
                    labelHidden
                    options={[
                      { label: "Ascending", value: "asc" },
                      { label: "Descending", value: "desc" },
                    ]}
                    value={sortDirection}
                    onChange={setSortDirection}
                  />
                </div>
              </div>
              <Tabs tabs={tabs} selected={selectedTab} onSelect={handleTabChange} />
              <IndexTable
                resourceName={{ singular: "product", plural: "products" }}
                itemCount={filteredProducts.length}
                headings={[
                  { title: "Product Name" },
                  { title: "Quantity" },
                  { title: "Status" },
                  { title: "Price" },
                  { title: "Product Type" },
                  { title: "Vendor" },
                ]}
                selectable={false}
              >
                {rowMarkup}
              </IndexTable>
              {filteredProducts.length === 0 && (
                <div style={{ textAlign: "center", padding: "24px" }}>
                  <Text as="p" tone="subdued">No products found matching your current filter.</Text>
                </div>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Top 5 Products & History Audit Log Row */}
        <Layout.Section>
          <Grid gap={{ xs: "200", md: "300" }}>
            <Grid.Cell columnSpan={{ xs: 12, lg: 4 }}>
              <Card>
                <BlockStack gap="300">
                  <BlockStack gap="100">
                    <Text as="h3" variant="headingSm">Top 5 Products (By Inventory)</Text>
                    <Text as="p" variant="bodyXs" tone="subdued">Products with the highest stock volumes</Text>
                  </BlockStack>

                  <BlockStack gap="300">
                    {topProducts.map((p, idx) => {
                      const qty = p.totalInventory ?? 0;
                      const progress = (qty / maxInventory) * 100;

                      return (
                        <Box key={p.id} padding="200" style={{ backgroundColor: "#f9fafb", borderRadius: "8px", border: "1px solid #f1f2f4" }}>
                          <BlockStack gap="200">
                            <div style={{ display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "nowrap", gap: "16px" }}>
                              <div style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: "12px", flex: 1, minWidth: 0 }}>
                                {/* Rank Circle */}
                                <div style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: "28px",
                                  height: "28px",
                                  borderRadius: "50%",
                                  backgroundColor: idx === 0 ? "#e0f2fe" : idx === 1 ? "#fef3c7" : idx === 2 ? "#f3f4f6" : "#f3f4f6",
                                  color: idx === 0 ? "#0369a1" : idx === 1 ? "#b45309" : idx === 2 ? "#4b5563" : "#4b5563",
                                  fontWeight: "bold",
                                  fontSize: "13px",
                                  flexShrink: 0
                                }}>
                                  {idx + 1}
                                </div>

                                {/* Title & Metadata */}
                                <div style={{ display: "flex", flexDirection: "column", gap: "2px", flex: 1, minWidth: 0 }}>
                                  <button
                                    onClick={() => setSelectedProduct(p)}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      padding: 0,
                                      color: "#005ea2",
                                      textDecoration: "underline",
                                      cursor: "pointer",
                                      fontWeight: "bold",
                                      textAlign: "left",
                                      fontSize: "14px",
                                      width: "100%",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap"
                                    }}
                                  >
                                    {p.title}
                                  </button>
                                  <span style={{ fontSize: "12px", color: "#61646a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {p.productType ? `${p.productType} • ` : ""}{p.vendor}
                                  </span>
                                </div>
                              </div>

                              {/* Right: Quantity Badge */}
                              <div style={{ flexShrink: 0 }}>
                                <Badge tone={qty >= 10 ? "success" : qty > 0 ? "warning" : "critical"}>
                                  {qty} units
                                </Badge>
                              </div>
                            </div>

                            {/* Relative Inventory Progress Bar */}
                            <ProgressBar progress={progress} size="xs" tone={qty >= 10 ? "success" : qty > 0 ? "warning" : "critical"} />
                          </BlockStack>
                        </Box>
                      );
                    })}
                  </BlockStack>
                </BlockStack>
              </Card>
            </Grid.Cell>

            <Grid.Cell columnSpan={{ xs: 12, lg: 8 }}>
              <Card>
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">Inventory History Log (Audit Log)</Text>
                  <IndexTable
                    resourceName={{ singular: "log", plural: "logs" }}
                    itemCount={mockHistory.length}
                    headings={[
                      { title: "Product" },
                      { title: "Adjustment" },
                      { title: "Reason" },
                      { title: "Date & Time" },
                      { title: "User" },
                    ]}
                    selectable={false}
                  >
                    {mockHistory.map((log, index) => (
                      <IndexTable.Row id={log.id} key={log.id} position={index}>
                        <IndexTable.Cell>
                          <Text variant="bodyMd" fontWeight="semibold" as="span" style={{ overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 1, WebkitBoxOrient: "vertical", maxWidth: "150px" }}>
                            {log.product}
                          </Text>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Badge tone={log.change.startsWith("+") ? "success" : "critical"}>
                            {log.change}
                          </Badge>
                        </IndexTable.Cell>
                        <IndexTable.Cell>{log.reason}</IndexTable.Cell>
                        <IndexTable.Cell>{log.date}</IndexTable.Cell>
                        <IndexTable.Cell>{log.user}</IndexTable.Cell>
                      </IndexTable.Row>
                    ))}
                  </IndexTable>
                </BlockStack>
              </Card>
            </Grid.Cell>
          </Grid>
        </Layout.Section>
      </Layout>
    </Page>

    {selectedProduct && (
      <Modal
        open={selectedProduct !== null}
        onClose={() => setSelectedProduct(null)}
        title={selectedProduct.title}
        primaryAction={{
          content: "Close Details",
          onAction: () => setSelectedProduct(null),
        }}
      >
        <Modal.Section>
            <BlockStack gap="400">
              <Grid>
                <Grid.Cell columnSpan={{ xs: 6, md: 4 }}>
                  <BlockStack gap="100">
                    <Text as="span" variant="bodySm" tone="subdued">Vendor</Text>
                    <Text as="p" variant="bodyMd" fontWeight="semibold">{selectedProduct.vendor}</Text>
                  </BlockStack>
                </Grid.Cell>
                <Grid.Cell columnSpan={{ xs: 6, md: 4 }}>
                  <BlockStack gap="100">
                    <Text as="span" variant="bodySm" tone="subdued">Product Type</Text>
                    <Text as="p" variant="bodyMd" fontWeight="semibold">{selectedProduct.productType || "N/A"}</Text>
                  </BlockStack>
                </Grid.Cell>
                <Grid.Cell columnSpan={{ xs: 6, md: 4 }}>
                  <BlockStack gap="100">
                    <Text as="span" variant="bodySm" tone="subdued">Overall Stock</Text>
                    <Text as="p" variant="bodyMd" fontWeight="semibold">{selectedProduct.totalInventory ?? 0} units</Text>
                  </BlockStack>
                </Grid.Cell>
              </Grid>
              <hr style={{ border: "0.5px solid #e1e3e5", margin: "8px 0" }} />
              <Text as="h3" variant="headingSm">Variants & Pricing Breakdown</Text>
              <IndexTable
                resourceName={{ singular: "variant", plural: "variants" }}
                itemCount={selectedProduct.variants?.edges?.length || 0}
                headings={[
                  { title: "Variant Name" },
                  { title: "SKU" },
                  { title: "Price" },
                  { title: "Stock Units" },
                ]}
                selectable={false}
              >
                {selectedProduct.variants?.edges?.map((edge, index) => {
                  const variant = edge.node;
                  return (
                    <IndexTable.Row id={variant.id} key={variant.id} position={index}>
                      <IndexTable.Cell><Text variant="bodyMd" fontWeight="semibold" as="span">{variant.title}</Text></IndexTable.Cell>
                      <IndexTable.Cell>{variant.sku || "N/A"}</IndexTable.Cell>
                      <IndexTable.Cell>${parseFloat(variant.price || "0").toFixed(2)}</IndexTable.Cell>
                      <IndexTable.Cell>{variant.inventoryQuantity ?? 0}</IndexTable.Cell>
                    </IndexTable.Row>
                  );
                })}
              </IndexTable>
            </BlockStack>
          </Modal.Section>
        </Modal>
      )}
    </div>
  );
}
