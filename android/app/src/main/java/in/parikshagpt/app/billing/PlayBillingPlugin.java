package in.parikshagpt.app.billing;

import android.app.Activity;
import android.util.Log;

import androidx.annotation.NonNull;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin {
    private static final String TAG = "PlayBillingPlugin";
    private BillingClient billingClient;
    private boolean connecting = false;
    private final Map<String, ProductDetails> productDetailsById = new HashMap<>();
    private PluginCall pendingPurchaseCall;

    @Override
    public void load() {
        billingClient = BillingClient.newBuilder(getContext())
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .setListener((billingResult, purchases) -> {
                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                    for (Purchase purchase : purchases) {
                        handlePurchase(purchase);
                    }
                    return;
                }
                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.USER_CANCELED) {
                    resolvePendingPurchase(null, true);
                    return;
                }
                rejectPendingPurchase("Purchase failed: " + billingResult.getDebugMessage());
            })
            .build();
    }

    @PluginMethod
    public void queryProducts(PluginCall call) {
        List<String> productIds = getProductIds(call);
        if (productIds.isEmpty()) {
            call.reject("No productIds provided.");
            return;
        }
        withReadyClient(call, () -> queryProductDetails(call, productIds));
    }

    @PluginMethod
    public void buyProduct(PluginCall call) {
        String productId = call.getString("productId", "");
        if (productId == null || productId.trim().isEmpty()) {
            call.reject("Missing productId.");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No Android activity available.");
            return;
        }

        if (pendingPurchaseCall != null) {
            call.reject("Another purchase is already in progress.");
            return;
        }

        ProductDetails details = productDetailsById.get(productId);
        if (details != null) {
            launchPurchaseFlow(call, details);
            return;
        }

        withReadyClient(call, () -> loadProductForPurchase(call, productId));
    }

    private void loadProductForPurchase(PluginCall call, String productId) {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        products.add(
            QueryProductDetailsParams.Product.newBuilder()
                .setProductId(productId)
                .setProductType(BillingClient.ProductType.INAPP)
                .build()
        );
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(products)
            .build();

        billingClient.queryProductDetailsAsync(params, (billingResult, queryResult) -> {
            if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Could not load Google Play product " + productId + ": " + billingResult.getDebugMessage());
                return;
            }
            List<ProductDetails> detailsList = queryResult.getProductDetailsList();
            if (detailsList.isEmpty()) {
                call.reject("Google Play did not return product " + productId + ". Check that the product is active in Play Console and this app is installed from an internal or closed testing track.");
                return;
            }
            ProductDetails details = detailsList.get(0);
            productDetailsById.put(productId, details);
            launchPurchaseFlow(call, details);
        });
    }

    private void launchPurchaseFlow(PluginCall call, ProductDetails details) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No Android activity available.");
            return;
        }

        pendingPurchaseCall = call;
        List<BillingFlowParams.ProductDetailsParams> productParams = new ArrayList<>();
        productParams.add(
            BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details)
                .build()
        );
        BillingFlowParams flowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(productParams)
            .build();
        BillingResult result = billingClient.launchBillingFlow(activity, flowParams);
        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
            rejectPendingPurchase("Could not launch billing: " + result.getDebugMessage());
        }
    }

    @PluginMethod
    public void queryPurchases(PluginCall call) {
        withReadyClient(call, () -> billingClient.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.INAPP)
                .build(),
            (billingResult, purchases) -> {
                if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject("Could not query purchases: " + billingResult.getDebugMessage());
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("purchases", purchasesToArray(purchases));
                call.resolve(ret);
            }
        ));
    }

    @PluginMethod
    public void finishPurchase(PluginCall call) {
        String purchaseToken = call.getString("purchaseToken", "");
        boolean consume = Boolean.TRUE.equals(call.getBoolean("consume", true));
        if (purchaseToken == null || purchaseToken.trim().isEmpty()) {
            call.reject("Missing purchaseToken.");
            return;
        }
        withReadyClient(call, () -> {
            if (consume) {
                ConsumeParams params = ConsumeParams.newBuilder()
                    .setPurchaseToken(purchaseToken)
                    .build();
                billingClient.consumeAsync(params, (billingResult, token) -> {
                    if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                        JSObject ret = new JSObject();
                        ret.put("purchaseToken", token);
                        call.resolve(ret);
                    } else {
                        call.reject("Could not consume purchase: " + billingResult.getDebugMessage());
                    }
                });
            } else {
                AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
                    .setPurchaseToken(purchaseToken)
                    .build();
                billingClient.acknowledgePurchase(params, billingResult -> {
                    if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                        call.resolve();
                    } else {
                        call.reject("Could not acknowledge purchase: " + billingResult.getDebugMessage());
                    }
                });
            }
        });
    }

    private void withReadyClient(PluginCall call, Runnable action) {
        if (billingClient != null && billingClient.isReady()) {
            action.run();
            return;
        }
        if (connecting) {
            call.reject("Billing service is connecting. Please try again.");
            return;
        }
        connecting = true;
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult billingResult) {
                connecting = false;
                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    action.run();
                } else {
                    call.reject("Billing unavailable: " + billingResult.getDebugMessage());
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                connecting = false;
            }
        });
    }

    private void queryProductDetails(PluginCall call, List<String> productIds) {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String productId : productIds) {
            products.add(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(productId)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
            );
        }

        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(products)
            .build();

        billingClient.queryProductDetailsAsync(params, (billingResult, queryResult) -> {
            if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Could not load products: " + billingResult.getDebugMessage());
                return;
            }

            JSArray productArray = new JSArray();
            productDetailsById.clear();
            for (ProductDetails details : queryResult.getProductDetailsList()) {
                productDetailsById.put(details.getProductId(), details);
                JSObject item = new JSObject();
                item.put("productId", details.getProductId());
                item.put("title", details.getTitle());
                item.put("description", details.getDescription());
                ProductDetails.OneTimePurchaseOfferDetails offer = details.getOneTimePurchaseOfferDetails();
                if (offer != null) {
                    item.put("formattedPrice", offer.getFormattedPrice());
                    item.put("priceAmountMicros", offer.getPriceAmountMicros());
                    item.put("priceCurrencyCode", offer.getPriceCurrencyCode());
                }
                productArray.put(item);
            }

            JSObject ret = new JSObject();
            ret.put("products", productArray);
            call.resolve(ret);
        });
    }

    private void handlePurchase(Purchase purchase) {
        if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
            JSObject purchaseJson = purchaseToJson(purchase);
            JSObject event = new JSObject();
            event.put("purchase", purchaseJson);
            notifyListeners("purchaseUpdated", event);
            resolvePendingPurchase(purchaseJson, false);
        } else if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            JSObject ret = new JSObject();
            ret.put("pending", true);
            resolvePendingPurchase(ret, false);
        }
    }

    private void resolvePendingPurchase(JSObject purchase, boolean cancelled) {
        if (pendingPurchaseCall == null) return;
        JSObject ret = new JSObject();
        if (cancelled) ret.put("cancelled", true);
        if (purchase != null) ret.put("purchase", purchase);
        pendingPurchaseCall.resolve(ret);
        pendingPurchaseCall = null;
    }

    private void rejectPendingPurchase(String message) {
        if (pendingPurchaseCall == null) return;
        pendingPurchaseCall.reject(message);
        pendingPurchaseCall = null;
    }

    private List<String> getProductIds(PluginCall call) {
        List<String> ids = new ArrayList<>();
        JSArray productIds = call.getArray("productIds");
        if (productIds == null) return ids;
        for (int i = 0; i < productIds.length(); i++) {
            try {
                String value = productIds.getString(i);
                if (value != null && !value.trim().isEmpty()) ids.add(value);
            } catch (JSONException exception) {
                Log.w(TAG, "Invalid product id at index " + i, exception);
            }
        }
        return ids;
    }

    private JSArray purchasesToArray(List<Purchase> purchases) {
        JSArray array = new JSArray();
        for (Purchase purchase : purchases) {
            array.put(purchaseToJson(purchase));
        }
        return array;
    }

    private JSObject purchaseToJson(Purchase purchase) {
        JSObject item = new JSObject();
        item.put("orderId", purchase.getOrderId());
        item.put("packageName", getContext().getPackageName());
        item.put("purchaseToken", purchase.getPurchaseToken());
        item.put("purchaseTime", purchase.getPurchaseTime());
        item.put("purchaseState", purchase.getPurchaseState());
        item.put("acknowledged", purchase.isAcknowledged());
        JSArray products = new JSArray();
        for (String productId : purchase.getProducts()) {
            products.put(productId);
        }
        item.put("products", products);
        return item;
    }
}
