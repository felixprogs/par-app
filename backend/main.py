"""
ПАР — backend для Telegram Mini App кофейни навынос.

Реальная логика (не заглушка):
- меню с ценами и модификаторами (объём/добавки)
- расчёт суммы заказа на сервере (клиенту не доверяем)
- очередь заказов со статусами: автопродвижение по времени + ручной
  advance для персонала (staff console)
- сам раздаёт фронтенд — один процесс, один порт

Запуск (из папки backend/):
    pip install fastapi uvicorn --break-system-packages
    uvicorn main:app --reload --port 8000

Откроется:
    http://localhost:8000/           — клиентский Mini App
    http://localhost:8000/admin.html — панель персонала
"""

import itertools
import time
from enum import Enum
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

app = FastAPI(title="ПАР — Coffee Mini App API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Меню (в реальном проекте — из БД/CMS)
# ---------------------------------------------------------------------------

MENU = [
    {"id": "espresso", "category": "Кофе", "name": "Эспрессо", "price": 4.5, "prep_min": 2, "popular": False, "image_url": "/img/espresso.jpg"},
    {"id": "americano", "category": "Кофе", "name": "Американо", "price": 5.0, "prep_min": 2, "popular": False, "image_url": "/img/americano.jpg"},
    {"id": "cappuccino", "category": "Кофе", "name": "Капучино", "price": 6.5, "prep_min": 3, "popular": True, "image_url": "/img/cappuccino.jpg"},
    {"id": "latte", "category": "Кофе", "name": "Латте", "price": 7.0, "prep_min": 3, "popular": True, "image_url": "/img/latte.jpg"},
    {"id": "raf", "category": "Кофе", "name": "Раф", "price": 7.5, "prep_min": 4, "popular": False, "image_url": "/img/raf.jpg"},
    {"id": "matcha", "category": "Чай", "name": "Матча латте", "price": 7.0, "prep_min": 3, "popular": False, "image_url": "/img/matcha.jpg"},
    {"id": "earl_grey", "category": "Чай", "name": "Эрл Грей", "price": 4.0, "prep_min": 2, "popular": False, "image_url": "/img/earl_grey.jpg"},
    {"id": "croissant", "category": "Выпечка", "name": "Круассан", "price": 3.5, "prep_min": 1, "popular": True, "image_url": "/img/croissant.jpg"},
    {"id": "cinnabon", "category": "Выпечка", "name": "Синнабон", "price": 4.5, "prep_min": 1, "popular": False, "image_url": "/img/cinnabon.jpg"},
    {"id": "sandwich", "category": "Еда", "name": "Сэндвич с индейкой", "price": 8.5, "prep_min": 5, "popular": False, "image_url": "/img/sandwich.jpg"},
    {"id": "bowl", "category": "Еда", "name": "Боул с киноа", "price": 9.5, "prep_min": 5, "popular": False, "image_url": "/img/bowl.jpg"},
]
MENU_BY_ID = {item["id"]: item for item in MENU}

SIZE_MULTIPLIER = {"S": 1.0, "M": 1.15, "L": 1.3}
EXTRAS = {
    "oat_milk": {"name": "Овсяное молоко", "price": 0.8},
    "extra_shot": {"name": "Доп. шот", "price": 1.2},
    "syrup": {"name": "Сироп", "price": 0.5},
}

# ---------------------------------------------------------------------------
# Заказы
# ---------------------------------------------------------------------------


class OrderStatus(str, Enum):
    RECEIVED = "Принят"
    PREPARING = "Готовится"
    READY = "Готов к выдаче"
    COMPLETED = "Выдан"


STATUS_FLOW = [OrderStatus.RECEIVED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.COMPLETED]


class CartItem(BaseModel):
    item_id: str
    qty: int = Field(gt=0, le=20)
    size: str = "M"
    extras: list[str] = []


class OrderRequest(BaseModel):
    items: list[CartItem]
    customer_name: str = "Гость"
    comment: Optional[str] = None


class OrderItemOut(BaseModel):
    name: str
    qty: int
    size: str
    extras: list[str]
    line_total: float


class OrderOut(BaseModel):
    order_id: int
    status: OrderStatus
    items: list[OrderItemOut]
    total: float
    eta_min: int
    created_at: float
    customer_name: str


_order_id_counter = itertools.count(1001)
ORDERS: dict[int, dict] = {}


def price_for(cart_item: CartItem) -> tuple[float, int]:
    menu_item = MENU_BY_ID.get(cart_item.item_id)
    if not menu_item:
        raise HTTPException(status_code=400, detail=f"Неизвестная позиция: {cart_item.item_id}")
    if cart_item.size not in SIZE_MULTIPLIER:
        raise HTTPException(status_code=400, detail=f"Неизвестный размер: {cart_item.size}")

    base = menu_item["price"] * SIZE_MULTIPLIER[cart_item.size]
    extras_total = 0.0
    for extra_id in cart_item.extras:
        extra = EXTRAS.get(extra_id)
        if not extra:
            raise HTTPException(status_code=400, detail=f"Неизвестная добавка: {extra_id}")
        extras_total += extra["price"]

    unit_price = round(base + extras_total, 2)
    return unit_price * cart_item.qty, menu_item["prep_min"]


def status_index(order: dict) -> int:
    """Индекс статуса = максимум из (время с момента заказа) и (ручной advance персонала).
    Так статус никогда не откатывается назад, а персонал может подтолкнуть готовку вручную."""
    elapsed_min = (time.time() - order["created_at"]) / 60
    eta = order["eta_min"]
    if elapsed_min >= eta:
        time_idx = 2  # "Готов к выдаче"
    elif elapsed_min >= eta * 0.4:
        time_idx = 1  # "Готовится"
    else:
        time_idx = 0  # "Принят"
    return max(time_idx, order.get("manual_index", 0))


def current_status(order: dict) -> OrderStatus:
    return STATUS_FLOW[status_index(order)]


# ---------------------------------------------------------------------------
# Роуты API
# ---------------------------------------------------------------------------


@app.get("/api/menu")
def get_menu():
    categories: dict[str, list] = {}
    for item in MENU:
        categories.setdefault(item["category"], []).append(item)
    return {"categories": categories, "sizes": list(SIZE_MULTIPLIER), "extras": EXTRAS}


@app.post("/api/order", response_model=OrderOut)
def create_order(payload: OrderRequest):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Корзина пуста")

    total = 0.0
    max_prep = 0
    items_out = []
    for cart_item in payload.items:
        line_total, prep_min = price_for(cart_item)
        total += line_total
        max_prep = max(max_prep, prep_min)
        menu_item = MENU_BY_ID[cart_item.item_id]
        items_out.append(
            OrderItemOut(
                name=menu_item["name"],
                qty=cart_item.qty,
                size=cart_item.size,
                extras=[EXTRAS[e]["name"] for e in cart_item.extras],
                line_total=round(line_total, 2),
            )
        )

    order_id = next(_order_id_counter)
    queue_penalty = sum(1 for o in ORDERS.values() if current_status(o) != OrderStatus.COMPLETED)
    eta_min = max_prep + queue_penalty * 2

    order = {
        "order_id": order_id,
        "items": items_out,
        "total": round(total, 2),
        "eta_min": eta_min,
        "created_at": time.time(),
        "customer_name": payload.customer_name,
        "comment": payload.comment,
        "manual_index": 0,
    }
    ORDERS[order_id] = order

    return OrderOut(
        order_id=order_id, status=OrderStatus.RECEIVED, items=items_out,
        total=order["total"], eta_min=eta_min, created_at=order["created_at"],
        customer_name=order["customer_name"],
    )


@app.get("/api/order/{order_id}", response_model=OrderOut)
def get_order(order_id: int):
    order = ORDERS.get(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    return OrderOut(
        order_id=order["order_id"], status=current_status(order), items=order["items"],
        total=order["total"], eta_min=order["eta_min"], created_at=order["created_at"],
        customer_name=order["customer_name"],
    )


# ---- Staff / admin ---------------------------------------------------------

@app.get("/api/orders")
def list_orders():
    """Для панели персонала: все заказы, новые сверху."""
    out = []
    for order in sorted(ORDERS.values(), key=lambda o: -o["created_at"]):
        out.append({
            "order_id": order["order_id"],
            "status": current_status(order).value,
            "status_index": status_index(order),
            "customer_name": order["customer_name"],
            "comment": order["comment"],
            "items": [f'{i.qty}× {i.name} [{i.size}]' for i in order["items"]],
            "total": order["total"],
            "eta_min": order["eta_min"],
            "created_at": order["created_at"],
        })
    return out


@app.post("/api/order/{order_id}/advance")
def advance_order(order_id: int):
    order = ORDERS.get(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    cur = status_index(order)
    if cur >= len(STATUS_FLOW) - 1:
        raise HTTPException(status_code=400, detail="Заказ уже выдан")
    order["manual_index"] = cur + 1
    return {"order_id": order_id, "status": current_status(order).value}


# ---------------------------------------------------------------------------
# Раздача фронтенда (../frontend рядом с backend/) — один порт на всё
# ---------------------------------------------------------------------------

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")