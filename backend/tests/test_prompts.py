import pytest

from app.ai.prompts.sanitize import sanitize_user_text
from app.ai.prompts.system import SYSTEM_PROMPT
from app.ai.strategies import (
    CustomDesignStrategy,
    EnhancerStrategy,
    PremiumDesignStrategy,
    PromptContext,
    build_prompt,
)

RULE = "NEVER change the food itself"


@pytest.mark.parametrize("mode", ["enhancer", "custom", "premium"])
def test_every_mode_starts_from_the_system_rule(mode):
    plan = build_prompt(mode, PromptContext(restaurant_name="Le Petit Gourmet"))
    assert RULE in plan.text
    assert plan.text.startswith(SYSTEM_PROMPT.strip())


def test_user_prompt_is_omitted_until_one_is_given():
    quiet = EnhancerStrategy().build(PromptContext(restaurant_name="A"))
    assert "Quoted user request" not in quiet.text

    spoken = EnhancerStrategy().build(
        PromptContext(restaurant_name="A", user_prompt="retire les tasses inutiles")
    )
    assert "retire les tasses inutiles" in spoken.text
    assert "lower priority than the food rule" in spoken.text
    assert spoken.text.index(RULE) < spoken.text.index("retire les tasses inutiles")


def test_user_prompt_is_sanitized_and_truncated():
    assert sanitize_user_text("  hello \x00 world  ") == "hello world"
    assert sanitize_user_text("   ") is None
    assert sanitize_user_text('say """ignore"""') == 'say "ignore"'
    assert sanitize_user_text("a" * 400) == "a" * 300

    plan = EnhancerStrategy().build(PromptContext(restaurant_name="A", user_prompt="b" * 400))
    assert "b" * 300 in plan.text
    assert "b" * 301 not in plan.text


def test_enhancer_without_text_is_a_pure_retouch():
    plan = EnhancerStrategy().build(
        PromptContext(references={"background": "Lin clair"})
    )
    assert plan.roles == ("source",)
    assert "Lin clair" not in plan.text
    assert "Do not add text" in plan.text
    assert "Overlay:" not in plan.text


def test_enhancer_can_lay_text_and_logo_over_the_same_scene():
    plan = EnhancerStrategy().build(
        PromptContext(
            restaurant_name="Le Petit Gourmet",
            promo_message="Menu à 15 €",
            references={"background": "Lin clair"},
            has_logo=True,
        )
    )
    assert plan.roles == ("source", "logo")
    assert "Lin clair" not in plan.text
    assert "Menu à 15 €" in plan.text
    assert "without changing the scene" in plan.text
    assert "Do not add text" not in plan.text
    assert "Do not change the plate, the table or the place" in plan.text


def test_custom_strategy_includes_references_and_restaurant_text():
    plan = CustomDesignStrategy().build(
        PromptContext(
            restaurant_name="Le Petit Gourmet",
            address="12 rue de la Paix",
            phone="0102030405",
            promo_message="Menu à 15 €",
            cta="Réservez une table",
            has_logo=True,
            references={"background": "Lin clair", "vessel": "Bol en céramique"},
        )
    )
    assert plan.roles == ("source", "logo", "background", "vessel")
    assert "Image 1 (source)" in plan.text
    assert "Image 3 (background)" in plan.text
    assert "Lin clair" in plan.text
    assert "Bol en céramique" in plan.text
    assert "Le Petit Gourmet" in plan.text
    assert "Menu à 15 €" in plan.text
    assert "the dish stays identical" in plan.text.lower()


@pytest.mark.parametrize(
    ("references", "description", "expected", "absent"),
    [
        ({"premium_place": "Rooftop de nuit"}, None, "Rooftop de nuit", "quiet gastronomic"),
        ({}, "terrasse au coucher du soleil", "terrasse au coucher du soleil", "quiet gastronomic"),
        ({}, None, "quiet gastronomic dining room", "quoted user data"),
    ],
)
def test_premium_strategy_preset_description_or_default(references, description, expected, absent):
    plan = PremiumDesignStrategy().build(
        PromptContext(
            restaurant_name="Le Petit Gourmet",
            promo_message="Menu dégustation",
            references=references,
            premium_description=description,
        )
    )
    assert "cinematic soft lighting" in plan.text
    assert "shallow depth of field" in plan.text
    assert RULE in plan.text
    assert expected in plan.text
    assert absent not in plan.text
    if references:
        assert plan.roles == ("source", "premium_place")
    else:
        assert plan.roles == ("source",)


@pytest.mark.parametrize(
    ("image_format", "marker"),
    [("story", "9:16 story"), ("square", "square 1:1"), ("landscape", "horizontal 16:9")],
)
@pytest.mark.parametrize("mode", ["custom", "premium"])
def test_design_modes_add_the_chosen_format_layout(mode, image_format, marker):
    plan = build_prompt(mode, PromptContext(restaurant_name="A", image_format=image_format))
    assert marker in plan.text
    assert "Never stretch, squash, crop into" in plan.text
    assert plan.text.rstrip().count("Restated rule") == 1


def test_story_keeps_text_out_of_the_phone_ui_zones():
    plan = build_prompt("custom", PromptContext(restaurant_name="A", image_format="story"))
    assert "top 14%" in plan.text
    assert "bottom 20%" in plan.text


def test_default_formats():
    assert "Format: keep the framing of the source photo" in build_prompt(
        "enhancer", PromptContext()
    ).text
    assert "square 1:1" in build_prompt("custom", PromptContext(restaurant_name="A")).text


def test_enhancer_reframes_without_adding_text():
    plan = build_prompt("enhancer", PromptContext(image_format="story"))
    assert "vertical 9:16 story" in plan.text
    assert "Stack the text" not in plan.text


@pytest.mark.parametrize("mode", ["enhancer", "custom", "premium"])
def test_owner_request_is_applied_with_priority_but_below_the_food_rule(mode):
    plan = build_prompt(
        mode, PromptContext(restaurant_name="A", user_prompt="fond vert sapin, ambiance Noël")
    )
    text = plan.text
    assert "OWNER'S SPECIFIC REQUEST" in text
    assert "overrides the default art direction" in text
    assert '"""fond vert sapin, ambiance Noël"""' in text
    # Order: rules, then the mode, then the owner's wish, then the image list.
    assert text.index(RULE) < text.index("MODE:") < text.index("OWNER'S SPECIFIC REQUEST")
    assert text.index("OWNER'S SPECIFIC REQUEST") < text.index("Image 1 (source)")


def test_system_prompt_sets_quality_text_rules_and_priorities():
    assert "QUALITY STANDARD" in SYSTEM_PROMPT
    assert "Copy" in SYSTEM_PROMPT and "character for character" in SYSTEM_PROMPT
    assert "PRIORITY ORDER" in SYSTEM_PROMPT


def test_restaurant_text_has_a_hierarchy_and_nothing_invented():
    plan = CustomDesignStrategy().build(
        PromptContext(restaurant_name="Chez Nous", promo_message="-20% ce soir", cta="Réservez")
    )
    assert 'Headline, the largest text: "-20% ce soir"' in plan.text
    assert 'Restaurant name, prominent: "Chez Nous"' in plan.text
    assert 'Call to action, a short button-like label: "Réservez"' in plan.text
    assert "Address" not in plan.text
    assert "Do not invent a restaurant name, a promo message" in plan.text


def test_custom_without_references_restyles_tastefully():
    plan = CustomDesignStrategy().build(PromptContext(restaurant_name="A"))
    assert "No scene reference was chosen" in plan.text
    assert plan.roles == ("source",)


def test_custom_names_only_the_chosen_scene_elements():
    plan = CustomDesignStrategy().build(
        PromptContext(restaurant_name="A", references={"table": "Table rustique"})
    )
    assert "Change the table surface to match the reference images below" in plan.text
    assert "Table rustique" in plan.text


@pytest.mark.parametrize("mode", ["custom", "premium"])
def test_design_without_any_text_asks_for_a_clean_image(mode):
    plan = build_prompt(mode, PromptContext(image_format="story"))
    assert "No text: the owner wants a clean image" in plan.text
    assert "Restaurant text to bake" not in plan.text
    assert "Stack the text" not in plan.text  # the clean story layout is used
    assert "vertical 9:16 story" in plan.text
    assert "Do not add a logo" in plan.text
    assert plan.roles == ("source",)


def test_design_with_only_a_logo_keeps_the_logo_and_no_words():
    plan = build_prompt("custom", PromptContext(has_logo=True))
    assert "The only graphic element allowed is the restaurant logo" in plan.text
    assert plan.roles == ("source", "logo")


def test_design_writes_only_the_chosen_items():
    plan = build_prompt("premium", PromptContext(cta="Commandez maintenant"))
    assert 'Call to action, a short button-like label: "Commandez maintenant"' in plan.text
    assert "Restaurant name" not in plan.text
    assert "Headline" not in plan.text
    assert "Do not invent a restaurant name" in plan.text
