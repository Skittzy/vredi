"""the shared model boundary stays predictable without making paid api calls."""
from types import SimpleNamespace

import agents.llm as llm
import pytest
from tools.schemas import ALL, SEARCH_COMPARABLES


class FakeCompletions:
    def __init__(self, message):
        self.message = message
        self.request = None

    def create(self, **request):
        self.request = request
        return SimpleNamespace(
            choices=[SimpleNamespace(message=self.message)],
        )


def fake_client(monkeypatch, message):
    completions = FakeCompletions(message)
    client = SimpleNamespace(
        chat=SimpleNamespace(completions=completions),
    )
    monkeypatch.setattr(llm, "client", lambda: client)
    return completions


class FakeResponses:
    def __init__(self, response):
        self.response = response
        self.request = None

    def create(self, **request):
        self.request = request
        return self.response


def test_text_request_returns_a_json_object(monkeypatch):
    completions = fake_client(
        monkeypatch,
        SimpleNamespace(content='{"category": "battery"}', tool_calls=None),
    )

    result = llm.ask("Identify this item")

    assert result == {"category": "battery"}
    assert completions.request["model"] == llm.MODEL_TEXT
    assert completions.request["response_format"] == {"type": "json_object"}


def test_image_request_uses_the_vision_model(monkeypatch):
    completions = fake_client(
        monkeypatch,
        SimpleNamespace(content='{"category": "appliance"}', tool_calls=None),
    )

    llm.ask("Identify this item", image_b64="encoded-photo")

    request = completions.request
    assert request["model"] == llm.MODEL_VISION
    image = request["messages"][1]["content"][1]
    assert image["image_url"]["url"] == "data:image/jpeg;base64,encoded-photo"
    assert image["image_url"]["detail"] == "original"


def test_multiple_images_are_sent_in_order_in_one_request(monkeypatch):
    completions = fake_client(
        monkeypatch,
        SimpleNamespace(content='{"model": "A168"}', tool_calls=None),
    )

    llm.ask("Compare the whole object and details", image_b64=[
        "whole-photo", "data:image/png;base64,label-photo", "damage-photo",
    ])

    content = completions.request["messages"][1]["content"]
    assert content[0] == {
        "type": "text", "text": "Compare the whole object and details",
    }
    assert [part["image_url"]["url"] for part in content[1:]] == [
        "data:image/jpeg;base64,whole-photo",
        "data:image/png;base64,label-photo",
        "data:image/jpeg;base64,damage-photo",
    ]


def test_web_search_uses_responses_api_and_returns_only_actual_sources(monkeypatch):
    response = SimpleNamespace(
        id="resp_1",
        output_text=(
            '{"candidates":[{"make":"Xiaomi","model":"13T",'
            '"visual_evidence":"camera layout","source_urls":'
            '["https://www.mi.com/global/xiaomi-13t/"]}]}'
        ),
        usage=None,
        model_dump=lambda: {"output": [{
            "type": "web_search_call",
            "action": {"sources": [
                {"url": "https://www.mi.com/global/xiaomi-13t/"},
            ]},
        }]},
    )
    responses = FakeResponses(response)
    monkeypatch.setattr(
        llm,
        "client",
        lambda: SimpleNamespace(responses=responses),
    )

    result, sources = llm.ask_with_web_search(
        "Identify the product and return JSON",
        image_b64="photo",
        json_schema={"type": "object"},
        schema_name="identity",
    )

    assert result["candidates"][0]["model"] == "13T"
    assert sources == ("https://www.mi.com/global/xiaomi-13t/",)
    assert responses.request["tools"] == [{
        "type": "web_search", "search_context_size": "medium",
    }]
    assert responses.request["tool_choice"] == "required"
    assert responses.request["max_tool_calls"] == 3
    assert responses.request["include"] == ["web_search_call.action.sources"]
    image = responses.request["input"][0]["content"][1]
    assert image["type"] == "input_image"
    assert image["image_url"] == "data:image/jpeg;base64,photo"


def test_web_search_tolerates_a_null_source_collection(monkeypatch):
    response = SimpleNamespace(
        id="resp_without_sources",
        output_text='{"candidates":[]}',
        usage=None,
        model_dump=lambda: {"output": [{
            "type": "web_search_call", "action": {"sources": None},
        }]},
    )
    monkeypatch.setattr(
        llm,
        "client",
        lambda: SimpleNamespace(responses=FakeResponses(response)),
    )

    result, sources = llm.ask_with_web_search(
        "Identify the product",
        image_b64="photo",
        json_schema={"type": "object"},
        schema_name="identity",
    )

    assert result == {"candidates": []}
    assert sources == ()


def test_more_than_three_images_are_rejected_before_an_api_call(monkeypatch):
    monkeypatch.setattr(
        llm,
        "client",
        lambda: pytest.fail("invalid image input must not reach OpenAI"),
    )

    with pytest.raises(ValueError, match="at most 3 images"):
        llm.ask("Too many", image_b64=["1", "2", "3", "4"])


@pytest.mark.parametrize("tool_name", ["search_comparables", "estimate_price"])
@pytest.mark.parametrize("use_default", [True, False])
def test_terra_tool_calls_disable_reasoning(monkeypatch, tool_name, use_default):
    monkeypatch.setattr(llm, "MODEL_TEXT", "gpt-5.6-terra")
    completions = fake_client(
        monkeypatch,
        SimpleNamespace(content=None, tool_calls=[SimpleNamespace(
            id="call_terra",
            function=SimpleNamespace(name=tool_name, arguments='{}'),
        )]),
    )
    annotations = []
    monkeypatch.setattr(llm.pipeline_trace, "annotate", lambda **data: annotations.append(data))

    llm.call_tool(
        "Call the requested tool", tools=ALL, tool_name=tool_name,
        model=None if use_default else "gpt-5.6-terra",
    )

    assert completions.request["reasoning_effort"] == "none"
    assert completions.request["tool_choice"]["function"]["name"] == tool_name
    assert {"reasoning_effort": "none"} in annotations


@pytest.mark.parametrize("image_b64", [None, "encoded-photo"])
def test_terra_without_tools_keeps_default_reasoning(monkeypatch, image_b64):
    completions = fake_client(
        monkeypatch, SimpleNamespace(content='{}', tool_calls=None),
    )
    llm.ask("Return JSON", model="gpt-5.6-terra", image_b64=image_b64)
    assert "reasoning_effort" not in completions.request


def test_other_models_do_not_receive_terra_tool_override(monkeypatch):
    completions = fake_client(
        monkeypatch, SimpleNamespace(content='{}', tool_calls=None),
    )
    llm.ask("Return JSON", model="gpt-4.1", tools=[SEARCH_COMPARABLES])
    assert "reasoning_effort" not in completions.request


def test_plain_tool_schemas_are_sent_as_function_tools(monkeypatch):
    call = SimpleNamespace(
        id="call_1",
        function=SimpleNamespace(
            name="search_comparables",
            arguments='{"query": "Delonghi"}',
        ),
    )
    completions = fake_client(
        monkeypatch,
        SimpleNamespace(content=None, tool_calls=[call]),
    )

    result = llm.ask("Find listings", tools=[SEARCH_COMPARABLES])

    assert completions.request["tools"] == [
        {"type": "function", "function": SEARCH_COMPARABLES}
    ]
    assert result == {
        "tool_calls": [
            {
                "id": "call_1",
                "name": "search_comparables",
                "arguments": {"query": "Delonghi"},
            }
        ]
    }


def test_client_has_a_timeout_and_exactly_one_retry(monkeypatch):
    settings = {}

    class FakeOpenAI:
        def __init__(self, **kwargs):
            settings.update(kwargs)

    monkeypatch.setattr(llm, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(llm, "_client", None)
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")

    llm.client()

    assert settings["timeout"] == llm.REQUEST_TIMEOUT_SECONDS
    assert settings["timeout"] == 120.0
    assert settings["max_retries"] == 1


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(None, 120.0), ("90", 90.0), ("120.5", 120.5)],
)
def test_model_timeout_is_configurable(raw, expected):
    assert llm._request_timeout_seconds(raw) == expected


@pytest.mark.parametrize("raw", ["not-a-number", "0", "601"])
def test_invalid_model_timeout_is_rejected(raw):
    with pytest.raises(ValueError, match="VREDI_MODEL_TIMEOUT_SECONDS"):
        llm._request_timeout_seconds(raw)


def test_client_raises_a_specific_failure_when_key_is_missing(monkeypatch):
    monkeypatch.setattr(llm, "_client", None)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    with pytest.raises(llm.MissingAPIKey):
        llm.client()


def test_call_tool_forces_one_named_model_tool_call(monkeypatch):
    call = SimpleNamespace(
        id="call_search",
        function=SimpleNamespace(
            name="search_comparables",
            arguments=(
                '{"query":"Casio watch","category":"electronics",'
                '"condition":"used","max_age_days":180}'
            ),
        ),
    )
    completions = fake_client(
        monkeypatch,
        SimpleNamespace(content=None, tool_calls=[call]),
    )

    arguments = llm.call_tool(
        "Search for this watch",
        tools=ALL,
        tool_name="search_comparables",
    )

    assert arguments["query"] == "Casio watch"
    assert completions.request["parallel_tool_calls"] is False
    assert completions.request["tool_choice"] == {
        "type": "function",
        "function": {"name": "search_comparables"},
    }
    assert {tool["function"]["name"] for tool in completions.request["tools"]} == {
        "search_comparables", "estimate_price", "impact",
    }


def test_call_tool_rejects_a_different_tool(monkeypatch):
    monkeypatch.setattr(
        llm,
        "ask",
        lambda *args, **kwargs: {
            "tool_calls": [{
                "id": "call_wrong",
                "name": "impact",
                "arguments": {},
            }]
        },
    )

    with pytest.raises(ValueError, match="expected 'search_comparables'"):
        llm.call_tool(
            "Search",
            tools=ALL,
            tool_name="search_comparables",
        )
