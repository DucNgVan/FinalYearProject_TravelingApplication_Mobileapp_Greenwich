import { renderHook, act } from '@testing-library/react-native';
import { usePaymentStore } from '../../../src/stores/payment.store';

describe('TDD RED Phase: Payment Cards Store & Card Validation', () => {
  beforeEach(() => {
    // Reset store before each test
    usePaymentStore.setState({
      cards: [
        {
          id: 'card-default-4821',
          cardNumber: '•••• •••• •••• 4821',
          rawNumber: '4821',
          cardHolder: 'GUEST TRAVELER',
          expiryDate: '08/28',
          cardType: 'Visa · Credit',
          brand: 'VISA',
          isDefault: true,
          usedFor: 'Flights & hotel bookings',
          gradient: ['#0E1B2C', '#14485A', '#0B7A75'],
        },
      ],
      selectedCardId: 'card-default-4821',
    });
  });

  test('RED-PAY-01: initial store should have default seed Visa card 4821', () => {
    const { result } = renderHook(() => usePaymentStore());
    expect(result.current.cards.length).toBe(1);
    expect(result.current.cards[0].brand).toBe('VISA');
    expect(result.current.cards[0].cardHolder).toBe('GUEST TRAVELER');
    expect(result.current.cards[0].expiryDate).toBe('08/28');
    expect(result.current.cards[0].isDefault).toBe(true);
    expect(result.current.getDefaultCard()?.id).toBe('card-default-4821');
  });

  test('RED-PAY-02: detectCardBrand accurately detects Visa, Mastercard, JCB, Napas', () => {
    const { result } = renderHook(() => usePaymentStore());
    expect(result.current.detectCardBrand('4111 2222 3333 4444')).toBe('VISA');
    expect(result.current.detectCardBrand('5100 1234 5678 9999')).toBe('MASTERCARD');
    expect(result.current.detectCardBrand('3528 1234 5678 9999')).toBe('JCB');
    expect(result.current.detectCardBrand('9704 1234 5678 9999')).toBe('NAPAS');
    expect(result.current.detectCardBrand('1234 5678 9999 0000')).toBe('GENERIC');
  });

  test('RED-PAY-03: formatCardNumber formats input into 4-digit chunks', () => {
    const { result } = renderHook(() => usePaymentStore());
    expect(result.current.formatCardNumber('4111222233334444')).toBe('4111 2222 3333 4444');
    expect(result.current.formatCardNumber('4111 222233')).toBe('4111 2222 33');
    expect(result.current.formatExpiry('0828')).toBe('08/28');
  });

  test('RED-PAY-04: addCard successfully stores new card and sets default if requested', () => {
    const { result } = renderHook(() => usePaymentStore());
    
    act(() => {
      result.current.addCard({
        cardNumber: '5100 1234 5678 9999',
        cardHolder: 'NGUYEN VAN DUC',
        expiryDate: '12/29',
        cvv: '888',
        isDefault: true,
      });
    });

    expect(result.current.cards.length).toBe(2);
    const newCard = result.current.cards.find(c => c.cardHolder === 'NGUYEN VAN DUC');
    expect(newCard).toBeDefined();
    expect(newCard.brand).toBe('MASTERCARD');
    expect(newCard.cardNumber).toBe('•••• •••• •••• 9999');
    expect(newCard.isDefault).toBe(true);

    // Old card should no longer be default
    const oldCard = result.current.cards.find(c => c.id === 'card-default-4821');
    expect(oldCard.isDefault).toBe(false);
  });

  test('RED-PAY-05: setDefaultCard updates default card and removeCard deletes card', () => {
    const { result } = renderHook(() => usePaymentStore());
    
    let addedId;
    act(() => {
      const added = result.current.addCard({
        cardNumber: '3528 1234 5678 1234',
        cardHolder: 'TRAVELER DUC',
        expiryDate: '05/30',
        cvv: '123',
        isDefault: false,
      });
      addedId = added?.id;
    });

    expect(result.current.cards.length).toBe(2);

    act(() => {
      result.current.setDefaultCard(addedId);
    });

    expect(result.current.getDefaultCard()?.id).toBe(addedId);

    act(() => {
      result.current.removeCard(addedId);
    });

    expect(result.current.cards.length).toBe(1);
    expect(result.current.cards.find(c => c.id === addedId)).toBeUndefined();
  });

  test('RED-CARD-MOB-01: fetchCards syncs from GET /payments/cards and addCard persists via POST /payments/cards without transmitting CVV', async () => {
    const apiClient = require('../../../src/api/client').default;
    const { setAuthToken, clearAuthToken } = require('../../../src/api/client');
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValueOnce({
      cards: [
        {
          id: 'db-card-1',
          paymentToken: 'tok_nx_abc',
          brand: 'VISA',
          last4: '4242',
          holderName: 'NGUYEN VAN DUC',
          expiryDate: '12/29',
          isDefault: true,
        },
      ],
    });
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValueOnce({
      card: {
        id: 'db-card-2',
        paymentToken: 'tok_nx_def',
        brand: 'MASTERCARD',
        last4: '4444',
        holderName: 'NGUYEN VAN DUC',
        expiryDate: '08/30',
        isDefault: false,
      },
    });

    setAuthToken('jwt-mobile-pay-test');
    try {
      const fetched = await usePaymentStore.getState().fetchCards();
      expect(getSpy).toHaveBeenCalledWith('/payments/cards');
      expect(fetched).toHaveLength(1);
      expect(usePaymentStore.getState().cards[0].id).toBe('db-card-1');

      await usePaymentStore.getState().syncAddCard({
        cardNumber: '5555 5555 5555 4444',
        cardHolder: 'NGUYEN VAN DUC',
        expiryDate: '08/30',
        cvv: '777',
      });

      expect(postSpy).toHaveBeenCalledWith(
        '/payments/cards',
        expect.not.objectContaining({ cvv: expect.anything() })
      );
      expect(usePaymentStore.getState().cards.some((c) => c.id === 'db-card-2')).toBe(true);
    } finally {
      clearAuthToken();
      getSpy.mockRestore();
      postSpy.mockRestore();
    }
  });

  test('RED-VNPAY-MOB-01: processCheckoutPayment(VNPAY) opens live VNPay Hosted Page in WebBrowser and verifies signed return params', async () => {
    const apiClient = require('../../../src/api/client').default;
    const WebBrowser = require('expo-web-browser');

    const postSpy = jest
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({
        paymentIntent: {
          transactionReference: 'NX-PAY-VNP-MOB-1',
          providerMode: 'LIVE',
          checkoutUrl: 'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_TxnRef=NX-PAY-VNP-MOB-1',
        },
      })
      .mockResolvedValueOnce({
        receipt: {
          transactionReference: 'NX-PAY-VNP-MOB-1',
          status: 'SUCCESS',
          paymentMethod: 'VNPAY',
        },
      });

    WebBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: 'nomadix://payment-return?vnp_TxnRef=NX-PAY-VNP-MOB-1&vnp_ResponseCode=00&vnp_SecureHash=validhash123',
    });

    try {
      const receipt = await usePaymentStore.getState().processCheckoutPayment({
        bookingType: 'FLIGHT',
        amount: 1500000,
        currency: 'VND',
        paymentMethod: 'VNPAY',
        description: 'Flight SGN DAD',
      });

      expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
        expect.stringContaining('sandbox.vnpaytest.vn'),
        'nomadix://payment-return'
      );
      expect(postSpy).toHaveBeenCalledWith(
        '/payments/vnpay/verify-return',
        expect.objectContaining({
          vnp_TxnRef: 'NX-PAY-VNP-MOB-1',
          vnp_ResponseCode: '00',
          vnp_SecureHash: 'validhash123',
        })
      );
      expect(receipt.status).toBe('SUCCESS');
    } finally {
      postSpy.mockRestore();
    }
  });
});
