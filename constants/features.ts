// Feature flags. Toggle these to gate app surfaces without deleting code.
//
// Go Cash wallet (rider top-up + driver withdraw + commission payout) is on
// regulatory hold. While OFF the app must:
//   - Hide Go Cash as a rider payment option (Cash only, payment_method 'cash')
//   - Hide wallet/balance cards, Top up and Withdraw screens
//   - Keep driver commission visible, but route "Pay commission" to a
//     "coming soon — contact support" message instead of the wallet flow
//   - Skip the Go Cash refund step during account deletion
//   - Drop Go Cash / wallet mentions from onboarding, help, FAQ and terms copy
// The code paths stay compiled so re-enabling is a single flip here.
export const GO_CASH_ENABLED = false;
