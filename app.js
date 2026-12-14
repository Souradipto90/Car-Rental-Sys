const SUPABASE_URL = 'https://clqfwigcjptjbnqaulkh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_GT6LZuaK3CpQDtEvJDRWhw_TSvIfTAN';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const FALLBACK_CARS = [
  { id: 'demo-1', model: 'Innova Crysta', brand: 'Toyota', reg_number: 'WB01AB1234', category: 'SUV', rate_per_day: 1800, is_available: true },
  { id: 'demo-2', model: 'City', brand: 'Honda', reg_number: 'WB04GH3456', category: 'Sedan', rate_per_day: 1600, is_available: true },
  { id: 'demo-3', model: 'Swift', brand: 'Maruti Suzuki', reg_number: 'WB03EF9012', category: 'Hatchback', rate_per_day: 1100, is_available: true }
];

let currentUser = null;
let currentRole = 'guest';
let availableCarsCache = [];
let selectedCar = null;
let searchParams = {};
let selectedRating = 0;

function showBanner(msg, ok = false) {
  const b = document.getElementById('banner');
  b.textContent = msg;
  b.classList.toggle('ok', ok);
  b.classList.remove('hidden');
}

function hideBanner() {
  document.getElementById('banner').classList.add('hidden');
}

/* --- VIEW SWITCHING --- */
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const view = btn.dataset.view;
    document.querySelectorAll('.view-section').forEach(s => s.classList.add('hidden'));
    document.getElementById(`view-${view}`).classList.remove('hidden');
    if (view === 'admin') loadAdminData();
  });
});

/* --- SUPABASE AUTH --- */
async function refreshAuthState() {
  const { data } = await db.auth.getUser();
  currentUser = data?.user || null;
  const statusEl = document.getElementById('authStatus');
  const logoutBtn = document.getElementById('logoutBtn');

  if (!currentUser) {
    currentRole = 'guest';
    statusEl.textContent = 'Guest';
    logoutBtn.classList.add('hidden');
    return;
  }

  const { data: profile } = await db
    .from('profiles')
    .select('role, full_name')
    .eq('id', currentUser.id)
    .single();

  currentRole = profile?.role || 'customer';
  statusEl.textContent = `${currentUser.email} (${currentRole})`;
  logoutBtn.classList.remove('hidden');
}

document.getElementById('loginBtn').addEventListener('click', async () => {
  hideBanner();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) return showBanner(error.message);
  await refreshAuthState();
  showBanner('Signed in successfully.', true);
});

document.getElementById('signupBtn').addEventListener('click', async () => {
  hideBanner();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const { data, error } = await db.auth.signUp({ email, password });
  if (error) return showBanner(error.message);
  if (data.user) {
    await db.from('profiles').upsert({
      id: data.user.id,
      full_name: email.split('@')[0],
      role: 'customer'
    });
  }
  await refreshAuthState();
  showBanner('Account created. Check email if confirmation is enabled.', true);
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await db.auth.signOut();
  await refreshAuthState();
  showBanner('Signed out.', true);
});

/* --- CUSTOMER SEARCH & BOOKING --- */
document.getElementById('searchCarsBtn').addEventListener('click', async () => {
  const location = document.getElementById('location').value.trim();
  const destination = document.getElementById('destination').value.trim() || location;
  const pickup = document.getElementById('pickup').value;
  const returnDate = document.getElementById('returnDate').value;
  const errEl = document.getElementById('searchError');

  if (!location || !pickup || !returnDate) {
    errEl.textContent = 'Please enter pickup location, pickup date, and return date.';
    return;
  }
  const diffDays = Math.ceil((new Date(returnDate) - new Date(pickup)) / (1000 * 60 * 60 * 24));
  if (diffDays < 1) {
    errEl.textContent = 'Return date must be at least 1 day after pickup date.';
    return;
  }
  errEl.textContent = '';
  searchParams = { location, destination, pickup, returnDate, days: diffDays };

  const { data: cars, error } = await db
    .from('cars')
    .select('*')
    .eq('is_available', true);

  availableCarsCache = (!error && cars && cars.length > 0) ? cars : FALLBACK_CARS;

  document.getElementById('searchPage').classList.add('hidden');
  document.getElementById('carsPage').classList.remove('hidden');
  renderCustomerCars();
});

function renderCustomerCars() {
  const list = document.getElementById('carsList');
  list.innerHTML = availableCarsCache.map((car, idx) => `
    <div class="car-card">
      <div>
        <h3>${car.brand ? car.brand + ' ' : ''}${car.model}</h3>
        <p class="muted">${car.category} • Plate: ${car.reg_number || 'N/A'}</p>
        <strong>₹${car.rate_per_day} / day</strong> (Est. ₹${Number(car.rate_per_day) * searchParams.days} for ${searchParams.days} day(s))
      </div>
      <button type="button" onclick="chooseCar(${idx})">Select</button>
    </div>
  `).join('');
}

window.chooseCar = function (idx) {
  selectedCar = availableCarsCache[idx];
  document.getElementById('carsPage').classList.add('hidden');
  document.getElementById('bookingPage').classList.remove('hidden');
  document.getElementById('selectedCarSummary').innerHTML = `
    <strong>${selectedCar.brand ? selectedCar.brand + ' ' : ''}${selectedCar.model}</strong><br/>
    Route: ${searchParams.location} → ${searchParams.destination}<br/>
    Dates: ${searchParams.pickup} to ${searchParams.returnDate} (${searchParams.days} day(s))<br/>
    Total Estimate: <strong>₹${Number(selectedCar.rate_per_day) * searchParams.days}</strong>
  `;
};

document.getElementById('backToSearchBtn').addEventListener('click', () => {
  document.getElementById('carsPage').classList.add('hidden');
  document.getElementById('searchPage').classList.remove('hidden');
});

document.getElementById('confirmBookingBtn').addEventListener('click', async () => {
  const name = document.getElementById('custName').value.trim();
  const phone = document.getElementById('custPhone').value.trim();
  const errEl = document.getElementById('bookingError');

  if (!name || !phone) {
    errEl.textContent = 'Please enter your name and phone number.';
    return;
  }
  errEl.textContent = '';

  let bookingRef = 'LOCAL-' + Math.floor(10000 + Math.random() * 90000);
  const totalAmount = Number(selectedCar.rate_per_day) * searchParams.days;

  if (currentUser && typeof selectedCar.id === 'number') {
    const { data: bookingRow, error } = await db
      .from('bookings')
      .insert({
        customer_id: currentUser.id,
        car_id: selectedCar.id,
        pickup_location: `${searchParams.location} (${name}, ${phone})`,
        destination_location: searchParams.destination,
        days: searchParams.days,
        status: 'pending'
      })
      .select()
      .single();

    if (!error && bookingRow) {
      bookingRef = `BOOK-${bookingRow.id}`;
      await db.from('payments_bills').insert({
        booking_id: bookingRow.id,
        total_amount: totalAmount,
        payment_status: 'unpaid',
        bill_number: `BILL-${bookingRow.id}-${Date.now().toString().slice(-4)}`
      });
      await db.from('cars').update({ is_available: false }).eq('id', selectedCar.id);
    }
  }

  document.getElementById('bookingPage').classList.add('hidden');
  document.getElementById('confirmationPage').classList.remove('hidden');
  document.getElementById('confirmationDetails').innerHTML = `
    <p><strong>Reference:</strong> ${bookingRef}</p>
    <p><strong>Customer:</strong> ${name} (${phone})</p>
    <p><strong>Vehicle:</strong> ${selectedCar.model}</p>
    <p><strong>Pickup → Destination:</strong> ${searchParams.location} → ${searchParams.destination}</p>
    <p><strong>Total Amount:</strong> ₹${totalAmount}</p>
  `;
});

document.getElementById('resetBookingBtn').addEventListener('click', () => {
  document.getElementById('confirmationPage').classList.add('hidden');
  document.getElementById('searchPage').classList.remove('hidden');
});

/* --- ADMIN INVENTORY & BOOKINGS --- */
async function loadAdminData() {
  const { data: cars } = await db.from('cars').select('*').order('id', { ascending: false });
  const list = cars || [];

  const total = list.length;
  const available = list.filter(c => c.is_available).length;
  const booked = list.filter(c => !c.is_available).length;

  document.getElementById('statTotal').textContent = total;
  document.getElementById('statAvailable').textContent = available;
  document.getElementById('statBooked').textContent = booked;
  document.getElementById('statMaintenance').textContent = 0;

  document.getElementById('adminCarsBody').innerHTML = list.map(c => `
    <tr>
      <td>${c.brand ? c.brand + ' ' : ''}${c.model}</td>
      <td>${c.reg_number}</td>
      <td>${c.category}</td>
      <td>₹${c.rate_per_day}</td>
      <td>${c.is_available ? 'Available' : 'Booked'}</td>
      <td><button type="button" class="small-btn secondary" onclick="toggleCarAvail(${c.id}, ${!c.is_available})">Toggle Avail</button></td>
    </tr>
  `).join('') || '<tr><td colspan="6">No cars in Supabase yet (or sign in as manager/admin).</td></tr>';

  const { data: bookings } = await db
    .from('bookings')
    .select('*, payments_bills(id, total_amount, payment_status, bill_number)')
    .order('id', { ascending: false });

  document.getElementById('adminBookingsBody').innerHTML = (bookings || []).map(b => {
    const bill = Array.isArray(b.payments_bills) ? b.payments_bills[0] : b.payments_bills;
    return `
      <tr>
        <td>#${b.id}</td>
        <td>${b.pickup_location} → ${b.destination_location}</td>
        <td>${b.days}</td>
        <td>${b.status}</td>
        <td>
          ${bill ? `${bill.bill_number} (₹${bill.total_amount} - ${bill.payment_status})` : 'No bill'}
          ${bill && bill.payment_status !== 'paid'
            ? `<button type="button" class="small-btn success-btn" onclick="markBillPaid(${bill.id})">Mark Paid</button>`
            : ''}
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="5">No bookings visible.</td></tr>';
}

document.getElementById('refreshInventoryBtn').addEventListener('click', loadAdminData);

document.getElementById('carForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideBanner();
  const payload = {
    model: document.getElementById('carModel').value.trim(),
    brand: document.getElementById('carBrand').value.trim(),
    reg_number: document.getElementById('carRegNo').value.trim().toUpperCase(),
    category: document.getElementById('carCategory').value,
    rate_per_day: parseFloat(document.getElementById('carRate').value),
    is_available: document.getElementById('carStatus').value === 'Available'
  };

  const { error } = await db.from('cars').insert(payload);
  if (error) return showBanner(`Could not add car: ${error.message}`);
  e.target.reset();
  showBanner('Vehicle added to Supabase!', true);
  loadAdminData();
});

window.toggleCarAvail = async function (id, nextAvail) {
  const { error } = await db.from('cars').update({ is_available: nextAvail }).eq('id', id);
  if (error) return showBanner(error.message);
  loadAdminData();
};

window.markBillPaid = async function (billId) {
  const { error } = await db
    .from('payments_bills')
    .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', billId);
  if (error) return showBanner(error.message);
  loadAdminData();
};

/* --- REVIEW MODULE --- */
const stars = document.querySelectorAll('#starRow .star');
stars.forEach(star => {
  const val = Number(star.dataset.value);
  star.addEventListener('click', () => {
    selectedRating = val;
    document.getElementById('rating-value').value = val;
    stars.forEach(s => s.classList.toggle('active', Number(s.dataset.value) <= val));
  });
  star.addEventListener('mouseenter', () => {
    stars.forEach(s => s.classList.toggle('hover', Number(s.dataset.value) <= val));
  });
  star.addEventListener('mouseleave', () => {
    stars.forEach(s => s.classList.remove('hover'));
  });
});

document.getElementById('give-rating-btn').addEventListener('click', () => {
  document.getElementById('step-1').classList.add('hidden');
  document.getElementById('step-2').classList.remove('hidden');
});

document.getElementById('review-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideBanner();
  const rating = Number(document.getElementById('rating-value').value);
  const rentalCode = document.getElementById('rental-id').value.trim();
  const comment = document.getElementById('comment').value.trim();

  if (rating < 1 || rating > 5) return showBanner('Please select a 1–5 star rating.');
  if (rentalCode.length < 3) return showBanner('Rental reference code must be at least 3 characters.');
  if (comment.length > 0 && comment.length < 5) return showBanner('Comment must be at least 5 characters or left blank.');

  if (currentUser) {
    const { error } = await db.from('reviews').insert({
      rental_code: rentalCode,
      rating,
      comment,
      created_by: currentUser.id
    });
    if (error) return showBanner(error.message);
  }

  document.getElementById('step-2').classList.add('hidden');
  document.getElementById('step-success').classList.remove('hidden');
});

document.getElementById('resetReviewBtn').addEventListener('click', () => {
  document.getElementById('step-success').classList.add('hidden');
  document.getElementById('step-1').classList.remove('hidden');
  document.getElementById('review-form').reset();
  selectedRating = 0;
  stars.forEach(s => s.classList.remove('active'));
});

refreshAuthState();
